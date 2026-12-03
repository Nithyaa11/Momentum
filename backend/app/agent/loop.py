"""The tool-calling loop.

The model gets the conversation and the tools; each step it either calls tools (we run
them and send the results back) or answers. Two ways to finish:

- Plain text answer, when no `final` tool is given.
- A call to the `final` tool, whose arguments are the structured result (a plan, a
  breakdown). Its arguments are validated like any tool's; if they're invalid the model
  sees the errors and can try again. If the model answers in text instead, it gets one
  reminder to call the final tool.

`max_steps` caps the number of LLM calls, so a confused model can't loop (and bill)
forever.
"""

import json
import logging
from dataclasses import dataclass, field
from typing import Any

from pydantic import BaseModel, ValidationError

from app.agent.tools import Tool, ToolContext
from app.llm import LLMClient, Message, Tier, ToolCall, ToolSpec, Usage

logger = logging.getLogger("momentum.agent")

MAX_ERROR_CHARS = 600  # validation errors sent back to the model, kept short


class AgentError(Exception):
    """The agent couldn't produce an answer (step limit, no final answer)."""


@dataclass(frozen=True)
class FinalTool:
    """The tool the model calls to hand in its result. It has no handler: its
    validated arguments are the result."""

    name: str
    description: str
    args: type[BaseModel]

    @property
    def spec(self) -> ToolSpec:
        schema = self.args.model_json_schema()
        schema.pop("title", None)
        return ToolSpec(name=self.name, description=self.description, parameters=schema)


@dataclass
class AgentResult:
    text: str | None = None
    output: BaseModel | None = None  # the validated final-tool arguments
    steps: int = 0
    usage: Usage = field(default_factory=Usage)
    trace: list[ToolCall] = field(default_factory=list)  # every tool call, in order


def run_agent(
    llm: LLMClient,
    ctx: ToolContext,
    *,
    purpose: str,
    tier: Tier,
    system: str,
    prompt: str,
    tools: list[Tool],
    final: FinalTool | None = None,
    max_steps: int = 6,
    temperature: float | None = None,
) -> AgentResult:
    by_name = {t.name: t for t in tools}
    specs = [t.spec for t in tools] + ([final.spec] if final else [])
    messages = [Message.user(prompt)]
    result = AgentResult()
    reminded = False

    for step in range(1, max_steps + 1):
        response = llm.generate(
            purpose=purpose,
            tier=tier,
            system=system,
            messages=messages,
            tools=specs,
            temperature=temperature,
            user_id=ctx.user.id,
        )
        result.steps = step
        result.usage = _add(result.usage, response.usage)
        messages.append(response.message)

        if not response.tool_calls:
            if final is None:
                result.text = response.text
                return result
            if reminded:
                raise AgentError(f"{purpose}: the model answered without calling {final.name}")
            reminded = True
            messages.append(Message.user(f"Hand in your answer by calling {final.name}."))
            continue

        for call in response.tool_calls:
            result.trace.append(call)
            if final and call.name == final.name:
                try:
                    result.output = final.args.model_validate(call.args)
                except ValidationError as exc:
                    messages.append(Message.tool(call.name, _invalid(exc)))
                    continue
                result.text = response.text
                logger.info("agent %s finished in %d steps", purpose, step)
                return result
            messages.append(Message.tool(call.name, run_tool(by_name, ctx, call)))

    raise AgentError(f"{purpose}: no answer after {max_steps} steps")


def run_tool(by_name: dict[str, Tool], ctx: ToolContext, call: ToolCall) -> dict[str, Any]:
    """Run one tool call. Problems become an `error` the model can read and react to."""
    tool = by_name.get(call.name)
    if tool is None:
        return {"error": f"Unknown tool '{call.name}'. Available: {', '.join(by_name)}."}
    try:
        args = tool.args.model_validate(call.args)
    except ValidationError as exc:
        return _invalid(exc)
    try:
        # A savepoint, so a failed query doesn't poison the session for later tools
        with ctx.db.begin_nested():
            return tool.handler(ctx, args)
    except Exception:
        logger.exception("tool %s failed", call.name)
        return {"error": f"{call.name} failed on our side. Continue without it."}


def _invalid(exc: ValidationError) -> dict[str, Any]:
    problems = [
        {"field": ".".join(str(p) for p in e["loc"]) or "(arguments)", "problem": e["msg"]}
        for e in exc.errors()
    ]
    text = json.dumps(problems)[:MAX_ERROR_CHARS]
    return {"error": f"Invalid arguments: {text}. Fix them and call again."}


def _add(a: Usage, b: Usage) -> Usage:
    return Usage(
        a.input_tokens + b.input_tokens,
        a.output_tokens + b.output_tokens,
        a.thinking_tokens + b.thinking_tokens,
    )
