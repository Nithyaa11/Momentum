"""Provider-neutral shapes for talking to an LLM. Nothing here knows about Gemini."""

from dataclasses import dataclass, field
from typing import Any, Literal

Tier = Literal["cheap", "strong"]


@dataclass(frozen=True)
class ToolSpec:
    """A function the model may call. `parameters` is a JSON Schema object."""

    name: str
    description: str
    parameters: dict[str, Any]


@dataclass(frozen=True)
class ToolCall:
    name: str
    args: dict[str, Any]


@dataclass
class Message:
    """One turn of a conversation.

    - role "user": `text` from us
    - role "model": `text` and/or `tool_calls` from the model
    - role "tool": the result of one tool call (`tool_name`, `tool_result`)

    `raw` keeps the provider's own representation of a model turn, so it can be sent
    back unchanged (some models attach signatures that must round-trip).
    """

    role: Literal["user", "model", "tool"]
    text: str | None = None
    tool_calls: list[ToolCall] = field(default_factory=list)
    tool_name: str | None = None
    tool_result: dict[str, Any] | None = None
    raw: Any = None

    @staticmethod
    def user(text: str) -> "Message":
        return Message(role="user", text=text)

    @staticmethod
    def tool(name: str, result: dict[str, Any]) -> "Message":
        return Message(role="tool", tool_name=name, tool_result=result)


@dataclass(frozen=True)
class Usage:
    input_tokens: int = 0
    output_tokens: int = 0
    thinking_tokens: int = 0  # billed like output on most models

    @property
    def total(self) -> int:
        return self.input_tokens + self.output_tokens + self.thinking_tokens


@dataclass
class LLMResponse:
    text: str | None
    tool_calls: list[ToolCall]
    usage: Usage
    model: str
    finish_reason: str | None
    # The model's turn, ready to append to the conversation for the next call
    message: Message
