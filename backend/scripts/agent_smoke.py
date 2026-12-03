"""Run the agent once for real: Gemini reads your dev data through the tools and hands
in a tiny structured answer. Uses GEMINI_API_KEY from .env.

    uv run python -m scripts.agent_smoke

Checks that real tool calls work end to end (schemas accepted, results sent back,
final tool called). Reads only; nothing is written except llm_calls rows.
"""

import sys

from pydantic import BaseModel, Field
from sqlalchemy import select

from app.agent import PLANNING_TOOLS, AgentError, FinalTool, ToolContext, run_agent
from app.config import get_settings
from app.db import SessionLocal
from app.llm import LLMError, build_llm_client
from app.models import User


class Pick(BaseModel):
    task_id: int = Field(description="The open task to do first today")
    minutes: int = Field(gt=0, description="Minutes to plan for it")
    why: str = Field(description="One short sentence")


def main() -> None:
    llm = build_llm_client(get_settings(), SessionLocal)
    if not llm.available:
        sys.exit("No GEMINI_API_KEY in backend/.env")

    with SessionLocal() as db:
        user = db.scalar(select(User).order_by(User.id).limit(1))
        if user is None:
            sys.exit("No user yet: run the seed script first")
        try:
            result = run_agent(
                llm,
                ToolContext(db=db, user=user),
                purpose="agent_smoke",
                tier="strong",
                system=(
                    "You help one person decide what to work on today. Look at their "
                    "profile, goals, open tasks and recent history with the tools, then "
                    "pick the single best task to start with."
                ),
                prompt="What should I do first today?",
                tools=PLANNING_TOOLS,
                final=FinalTool("submit_pick", "Hand in the task to do first.", Pick),
            )
        except (AgentError, LLMError) as exc:
            sys.exit(f"Agent failed: {type(exc).__name__}: {exc}")

    print("Tools called:", ", ".join(f"{c.name}({c.args or ''})" for c in result.trace))
    print(f"Steps: {result.steps}, tokens: {result.usage.total}")
    print("Answer:", result.output.model_dump())


if __name__ == "__main__":
    main()
