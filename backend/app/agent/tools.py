"""Tools the planning agent can call.

Each tool is a small, read-only query that returns compact JSON. Compact matters: tool
results are sent to the LLM on every following step, so they cost tokens each time.
Arguments are validated with Pydantic before a handler runs; anything invalid goes back
to the model as an error it can fix, instead of failing the request.
"""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.llm import ToolSpec
from app.models import Goal, Plan, PlanItem, Task, User
from app.models.enums import GoalStatus, TaskStatus
from app.services.plan_service import today_for

WEEKDAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
MAX_TASKS = 50  # caps a single result; plenty for one person's open tasks


@dataclass
class ToolContext:
    db: Session
    user: User

    @property
    def today(self) -> date:
        return today_for(self.user)


class NoArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")


@dataclass(frozen=True)
class Tool:
    name: str
    description: str
    args: type[BaseModel]
    handler: Callable[[ToolContext, Any], dict[str, Any]]

    @property
    def spec(self) -> ToolSpec:
        schema = self.args.model_json_schema()
        schema.pop("title", None)
        return ToolSpec(name=self.name, description=self.description, parameters=schema)


# ---------- Handlers ----------


def get_profile(ctx: ToolContext, _: NoArgs) -> dict[str, Any]:
    user, today = ctx.user, ctx.today
    weekday = WEEKDAYS[today.weekday()]
    return {
        "name": user.name,
        "today": today.isoformat(),
        "weekday": weekday,
        "free_minutes_today": user.availability.get(weekday, 0),
        "free_minutes_by_weekday": {d: user.availability.get(d, 0) for d in WEEKDAYS},
        "best_time_of_day": user.best_time_of_day,
    }


def list_goals(ctx: ToolContext, _: NoArgs) -> dict[str, Any]:
    goals = ctx.db.scalars(
        select(Goal)
        .where(Goal.user_id == ctx.user.id, Goal.status == GoalStatus.ACTIVE)
        .order_by(Goal.priority, Goal.created_at)
    )
    today = ctx.today
    return {
        "goals": [
            {
                "id": g.id,
                "title": g.title,
                "category": g.category,
                "priority": {1: "high", 2: "medium", 3: "low"}[g.priority],
                "target_date": g.target_date.isoformat() if g.target_date else None,
                "days_left": (g.target_date - today).days if g.target_date else None,
            }
            for g in goals
        ]
    }


class ListTasksArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")
    goal_id: int | None = Field(default=None, description="Only tasks of this goal")


def list_open_tasks(ctx: ToolContext, args: ListTasksArgs) -> dict[str, Any]:
    query = select(Task).where(Task.user_id == ctx.user.id, Task.status == TaskStatus.TODO)
    if args.goal_id is not None:
        query = query.where(Task.goal_id == args.goal_id)
    tasks = list(ctx.db.scalars(query.order_by(Task.created_at, Task.id).limit(MAX_TASKS + 1)))
    result: dict[str, Any] = {
        "tasks": [
            {
                "id": t.id,
                "goal_id": t.goal_id,
                "title": t.title,
                "category": t.category,
                "estimated_minutes": t.estimated_minutes,
                "times_skipped": t.times_skipped,
            }
            for t in tasks[:MAX_TASKS]
        ]
    }
    if len(tasks) > MAX_TASKS:
        result["note"] = f"Showing the first {MAX_TASKS}; filter by goal_id to see others."
    return result


class HistoryArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")
    days: int = Field(default=7, ge=1, le=28, description="How many past days to include")


def get_recent_history(ctx: ToolContext, args: HistoryArgs) -> dict[str, Any]:
    """Planned vs actual for recent days: the signal Momentum learns from."""
    today = ctx.today
    plans = ctx.db.scalars(
        select(Plan)
        .where(
            Plan.user_id == ctx.user.id,
            Plan.date >= today - timedelta(days=args.days),
            Plan.date < today,
        )
        .options(
            selectinload(Plan.items).selectinload(PlanItem.task),
            selectinload(Plan.items).selectinload(PlanItem.completion),
        )
        .order_by(Plan.date)
    )
    days = []
    for plan in plans:
        items = []
        for item in plan.items:
            c = item.completion
            entry: dict[str, Any] = {
                "task": item.task.title,
                "category": item.task.category,
                "planned_minutes": item.planned_minutes,
                "outcome": c.outcome if c else "no_check_in",
            }
            if c and c.outcome != "skipped":
                entry["actual_minutes"] = c.actual_minutes
            if c and c.skip_reason:
                entry["skip_reason"] = c.skip_reason
            items.append(entry)
        days.append({"date": plan.date.isoformat(), "items": items})
    return {"days": days}


def get_today_plan(ctx: ToolContext, _: NoArgs) -> dict[str, Any]:
    plan = ctx.db.scalar(
        select(Plan)
        .where(Plan.user_id == ctx.user.id, Plan.date == ctx.today)
        .options(
            selectinload(Plan.items).selectinload(PlanItem.task),
            selectinload(Plan.items).selectinload(PlanItem.completion),
        )
    )
    if plan is None:
        return {"plan": None}
    return {
        "plan": {
            "status": plan.status,
            "items": [
                {
                    "task_id": i.task_id,
                    "task": i.task.title,
                    "planned_minutes": i.planned_minutes,
                    "checked_in": i.completion is not None,
                }
                for i in plan.items
            ],
        }
    }


# ---------- Registry ----------

PLANNING_TOOLS: list[Tool] = [
    Tool(
        "get_profile",
        "The user's name, today's date and weekday, free minutes today and per weekday, "
        "and the time of day they focus best.",
        NoArgs,
        get_profile,
    ),
    Tool(
        "list_goals",
        "Active goals, highest priority first, with target dates and days left.",
        NoArgs,
        list_goals,
    ),
    Tool(
        "list_open_tasks",
        "Tasks not done yet, with estimated minutes and how often each was skipped.",
        ListTasksArgs,
        list_open_tasks,
    ),
    Tool(
        "get_recent_history",
        "Recent days: what was planned and what actually happened (done, partial with real "
        "minutes, or skipped with a reason).",
        HistoryArgs,
        get_recent_history,
    ),
    Tool(
        "get_today_plan",
        "Today's plan if one exists, and which steps are already checked in.",
        NoArgs,
        get_today_plan,
    ),
]
