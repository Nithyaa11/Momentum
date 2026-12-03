"""The agent's tools (against the test database) and the tool-calling loop (with a
scripted fake model, no network)."""

from datetime import timedelta

import pytest
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.agent import PLANNING_TOOLS, AgentError, FinalTool, ToolContext, run_agent
from app.agent.tools import Tool
from app.llm import LLMClient, LLMResponse, Message, ToolCall, Usage
from app.models import Completion, Goal, Plan, PlanItem, Task, User
from app.models.enums import GoalStatus, Outcome, PlanStatus, SkipReason, TaskStatus
from app.services.plan_service import today_for

from tests.test_llm import FakeProvider, ListRecorder

AVAILABILITY = {"mon": 60, "tue": 45, "wed": 60, "thu": 30, "fri": 60, "sat": 120, "sun": 90}

# ---------- Fixtures ----------


@pytest.fixture
def ctx(db: Session) -> ToolContext:
    user = User(name="Sam", timezone="UTC", availability=AVAILABILITY, best_time_of_day="morning")
    db.add(user)
    db.flush()
    return ToolContext(db=db, user=user)


def add_goal(ctx: ToolContext, title: str, priority: int = 2, **kw) -> Goal:
    goal = Goal(user_id=ctx.user.id, title=title, category="learning", priority=priority, **kw)
    ctx.db.add(goal)
    ctx.db.flush()
    return goal


def add_task(ctx: ToolContext, title: str, minutes: int = 30, goal: Goal | None = None, **kw):
    task = Task(
        user_id=ctx.user.id,
        goal_id=goal.id if goal else None,
        title=title,
        category="learning",
        estimated_minutes=minutes,
        **kw,
    )
    ctx.db.add(task)
    ctx.db.flush()
    return task


def tool(name: str):
    return next(t for t in PLANNING_TOOLS if t.name == name)


def call(ctx: ToolContext, name: str, **args):
    t = tool(name)
    return t.handler(ctx, t.args.model_validate(args))


# ---------- Tools ----------


def test_profile_gives_today_and_free_time(ctx: ToolContext) -> None:
    profile = call(ctx, "get_profile")

    today = today_for(ctx.user)
    assert profile["today"] == today.isoformat()
    assert profile["free_minutes_today"] == AVAILABILITY[profile["weekday"]]
    assert list(profile["free_minutes_by_weekday"]) == list(AVAILABILITY)
    assert profile["best_time_of_day"] == "morning"


def test_goals_are_active_only_and_by_priority(ctx: ToolContext) -> None:
    today = today_for(ctx.user)
    add_goal(ctx, "Low", priority=3)
    add_goal(ctx, "High", priority=1, target_date=today + timedelta(days=10))
    add_goal(ctx, "Old", priority=1, status=GoalStatus.ARCHIVED)

    goals = call(ctx, "list_goals")["goals"]

    assert [g["title"] for g in goals] == ["High", "Low"]
    assert goals[0]["priority"] == "high" and goals[0]["days_left"] == 10
    assert goals[1]["target_date"] is None


def test_open_tasks_skip_done_and_filter_by_goal(ctx: ToolContext) -> None:
    sql = add_goal(ctx, "SQL")
    add_task(ctx, "JOINs", 40, sql, times_skipped=2)
    add_task(ctx, "Finished", goal=sql, status=TaskStatus.DONE)
    add_task(ctx, "Passport")

    everything = call(ctx, "list_open_tasks")["tasks"]
    only_sql = call(ctx, "list_open_tasks", goal_id=sql.id)["tasks"]

    assert [t["title"] for t in everything] == ["JOINs", "Passport"]
    assert only_sql == [
        {
            "id": only_sql[0]["id"],
            "goal_id": sql.id,
            "title": "JOINs",
            "category": "learning",
            "estimated_minutes": 40,
            "times_skipped": 2,
        }
    ]


def test_history_shows_planned_vs_actual(ctx: ToolContext) -> None:
    today = today_for(ctx.user)
    a, b, c = add_task(ctx, "A", 30), add_task(ctx, "B", 45), add_task(ctx, "C", 20)
    plan = Plan(user_id=ctx.user.id, date=today - timedelta(days=1), status=PlanStatus.ACCEPTED)
    plan.items = [
        PlanItem(task_id=a.id, position=0, planned_minutes=30),
        PlanItem(task_id=b.id, position=1, planned_minutes=45),
        PlanItem(task_id=c.id, position=2, planned_minutes=20),
    ]
    plan.items[0].completion = Completion(outcome=Outcome.PARTIAL, actual_minutes=50)
    plan.items[1].completion = Completion(
        outcome=Outcome.SKIPPED, skip_reason=SkipReason.TOO_TIRED
    )
    old = Plan(user_id=ctx.user.id, date=today - timedelta(days=10))
    ctx.db.add_all([plan, old])
    ctx.db.flush()

    days = call(ctx, "get_recent_history", days=7)["days"]

    assert len(days) == 1  # the 10-day-old plan is outside the window
    assert days[0]["items"] == [
        {
            "task": "A",
            "category": "learning",
            "planned_minutes": 30,
            "outcome": "partial",
            "actual_minutes": 50,
        },
        {
            "task": "B",
            "category": "learning",
            "planned_minutes": 45,
            "outcome": "skipped",
            "skip_reason": "too_tired",
        },
        {"task": "C", "category": "learning", "planned_minutes": 20, "outcome": "no_check_in"},
    ]


def test_today_plan(ctx: ToolContext) -> None:
    assert call(ctx, "get_today_plan") == {"plan": None}

    task = add_task(ctx, "A", 30)
    plan = Plan(user_id=ctx.user.id, date=today_for(ctx.user))
    plan.items = [PlanItem(task_id=task.id, position=0, planned_minutes=25)]
    ctx.db.add(plan)
    ctx.db.flush()

    assert call(ctx, "get_today_plan")["plan"] == {
        "status": "proposed",
        "items": [{"task_id": task.id, "task": "A", "planned_minutes": 25, "checked_in": False}],
    }


def test_tool_schemas_are_plain_json_schema() -> None:
    specs = {t.name: t.spec for t in PLANNING_TOOLS}

    assert specs["get_profile"].parameters == {
        "type": "object",
        "properties": {},
        "additionalProperties": False,
    }
    days = specs["get_recent_history"].parameters["properties"]["days"]
    assert (days["minimum"], days["maximum"]) == (1, 28)


# ---------- Loop (scripted model) ----------


def model_turn(*calls: ToolCall, text: str | None = None) -> LLMResponse:
    return LLMResponse(
        text=text,
        tool_calls=list(calls),
        usage=Usage(100, 10, 5),
        model="m",
        finish_reason="STOP",
        message=Message(role="model", text=text, tool_calls=list(calls)),
    )


def agent(*script) -> tuple[LLMClient, FakeProvider]:
    provider = FakeProvider(*script)
    client = LLMClient(provider, cheap_model="c", strong_model="s", recorder=ListRecorder())
    return client, provider


def tool_results(provider: FakeProvider, call_index: int) -> list[dict]:
    """The tool results the model saw at the start of a given call."""
    return [m.tool_result for m in provider.calls[call_index]["messages"] if m.role == "tool"]


class Answer(BaseModel):
    summary: str = Field(min_length=3)
    minutes: int = Field(gt=0)


FINAL = FinalTool("submit_answer", "Hand in the answer.", Answer)


def run(llm: LLMClient, ctx: ToolContext, **kw):
    defaults = dict(
        purpose="test", tier="cheap", system="You plan.", prompt="Go", tools=PLANNING_TOOLS
    )
    return run_agent(llm, ctx, **(defaults | kw))


def test_runs_tools_and_returns_the_text_answer(ctx: ToolContext) -> None:
    add_goal(ctx, "SQL")
    llm, provider = agent(
        model_turn(ToolCall("get_profile", {}), ToolCall("list_goals", {})),
        model_turn(text="Do SQL first."),
    )

    result = run(llm, ctx)

    assert result.text == "Do SQL first."
    assert result.steps == 2
    assert result.usage == Usage(200, 20, 10)
    assert [c.name for c in result.trace] == ["get_profile", "list_goals"]
    profile, goals = tool_results(provider, 1)
    assert profile["name"] == "Sam"
    assert goals["goals"][0]["title"] == "SQL"
    # Every call gets the tools and is tied to the user
    assert [t.name for t in provider.calls[0]["tools"]] == [t.name for t in PLANNING_TOOLS]


def test_final_tool_result_is_validated(ctx: ToolContext) -> None:
    llm, provider = agent(
        model_turn(ToolCall("submit_answer", {"summary": "ok", "minutes": 0})),
        model_turn(ToolCall("submit_answer", {"summary": "Two tasks", "minutes": 45})),
    )

    result = run(llm, ctx, final=FINAL)

    assert result.output == Answer(summary="Two tasks", minutes=45)
    error = tool_results(provider, 1)[0]["error"]
    assert "summary" in error and "minutes" in error
    assert "submit_answer" in [t.name for t in provider.calls[0]["tools"]]


def test_text_instead_of_final_tool_gets_one_reminder(ctx: ToolContext) -> None:
    llm, provider = agent(
        model_turn(text="Here's my plan..."),
        model_turn(ToolCall("submit_answer", {"summary": "Two tasks", "minutes": 45})),
    )

    assert run(llm, ctx, final=FINAL).output.minutes == 45
    assert provider.calls[1]["messages"][-1].text == "Hand in your answer by calling submit_answer."

    stubborn, _ = agent(model_turn(text="No."), model_turn(text="Still no."))
    with pytest.raises(AgentError, match="without calling submit_answer"):
        run(stubborn, ctx, final=FINAL)


def test_bad_calls_are_reported_back_to_the_model(ctx: ToolContext) -> None:
    def broken(_ctx, _args):
        raise RuntimeError("boom")

    tools = [*PLANNING_TOOLS, Tool("broken", "Always fails", tool("get_profile").args, broken)]
    llm, provider = agent(
        model_turn(
            ToolCall("make_coffee", {}),
            ToolCall("get_recent_history", {"days": 99}),
            ToolCall("broken", {}),
            ToolCall("get_profile", {}),
        ),
        model_turn(text="Done anyway."),
    )

    result = run(llm, ctx, tools=tools)

    unknown, invalid, failed, profile = tool_results(provider, 1)
    assert "Unknown tool 'make_coffee'" in unknown["error"]
    assert "days" in invalid["error"] and "28" in invalid["error"]
    assert "broken failed" in failed["error"] and "boom" not in failed["error"]
    assert profile["name"] == "Sam"  # the session still works after the failure
    assert result.text == "Done anyway."


def test_stops_at_the_step_limit(ctx: ToolContext) -> None:
    llm, provider = agent(*[model_turn(ToolCall("get_profile", {}))] * 3)

    with pytest.raises(AgentError, match="after 3 steps"):
        run(llm, ctx, max_steps=3)
    assert len(provider.calls) == 3
