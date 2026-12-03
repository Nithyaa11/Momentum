"""Gemini over its REST API (generativelanguage.googleapis.com, v1beta).

Only translation lives here: our Message/ToolSpec shapes in, LLMResponse out.
Retries, routing and logging are the client's job.
"""

from typing import Any

import httpx

from app.llm.errors import (
    LLMBadResponse,
    LLMError,
    LLMRateLimited,
    LLMServerError,
    LLMUnavailable,
)
from app.llm.types import LLMResponse, Message, ToolCall, ToolSpec, Usage

BASE_URL = "https://generativelanguage.googleapis.com/v1beta"


class GeminiProvider:
    name = "gemini"

    def __init__(
        self,
        api_key: str,
        timeout: float = 30,
        transport: httpx.BaseTransport | None = None,  # tests pass a MockTransport
    ) -> None:
        self._http = httpx.Client(
            base_url=BASE_URL,
            timeout=timeout,
            headers={"x-goog-api-key": api_key},  # header, so the key never lands in URLs/logs
            transport=transport,
        )

    def generate(
        self,
        *,
        model: str,
        system: str | None,
        messages: list[Message],
        tools: list[ToolSpec] | None = None,
        json_schema: dict[str, Any] | None = None,
        temperature: float | None = None,
        max_output_tokens: int | None = None,
    ) -> LLMResponse:
        body = build_request(
            system=system,
            messages=messages,
            tools=tools,
            json_schema=json_schema,
            temperature=temperature,
            max_output_tokens=max_output_tokens,
        )
        try:
            response = self._http.post(f"/models/{model}:generateContent", json=body)
        except httpx.TimeoutException as exc:
            raise LLMServerError("Gemini timed out") from exc
        except httpx.HTTPError as exc:
            raise LLMUnavailable(f"Can't reach Gemini: {type(exc).__name__}") from exc

        if response.status_code != 200:
            raise _error_for(response)
        return parse_response(response.json(), model)


def build_request(
    *,
    system: str | None,
    messages: list[Message],
    tools: list[ToolSpec] | None,
    json_schema: dict[str, Any] | None,
    temperature: float | None,
    max_output_tokens: int | None,
) -> dict[str, Any]:
    body: dict[str, Any] = {"contents": _contents(messages)}
    if system:
        body["systemInstruction"] = {"parts": [{"text": system}]}
    if tools:
        body["tools"] = [
            {
                "functionDeclarations": [
                    {
                        "name": t.name,
                        "description": t.description,
                        # Full JSON Schema (e.g. from Pydantic), not the older OpenAPI subset
                        "parametersJsonSchema": t.parameters,
                    }
                    for t in tools
                ]
            }
        ]
    config: dict[str, Any] = {}
    if temperature is not None:
        config["temperature"] = temperature
    if max_output_tokens is not None:
        config["maxOutputTokens"] = max_output_tokens
    if json_schema is not None:
        config["responseMimeType"] = "application/json"
        config["responseJsonSchema"] = json_schema
    if config:
        body["generationConfig"] = config
    return body


def _contents(messages: list[Message]) -> list[dict[str, Any]]:
    contents: list[dict[str, Any]] = []
    for i, message in enumerate(messages):
        content = _content(message)
        # Results of parallel tool calls go back together, in one turn
        if message.role == "tool" and i > 0 and messages[i - 1].role == "tool":
            contents[-1]["parts"] += content["parts"]
        else:
            contents.append(content)
    return contents


def _content(message: Message) -> dict[str, Any]:
    if message.role == "model":
        if message.raw is not None:
            return message.raw  # exactly what Gemini sent, including any thought signatures
        parts: list[dict[str, Any]] = []
        if message.text:
            parts.append({"text": message.text})
        parts += [{"functionCall": {"name": c.name, "args": c.args}} for c in message.tool_calls]
        return {"role": "model", "parts": parts}
    if message.role == "tool":
        return {
            "role": "user",
            "parts": [
                {
                    "functionResponse": {
                        "name": message.tool_name,
                        "response": message.tool_result or {},
                    }
                }
            ],
        }
    return {"role": "user", "parts": [{"text": message.text or ""}]}


def parse_response(data: dict[str, Any], model: str) -> LLMResponse:
    meta = data.get("usageMetadata") or {}
    usage = Usage(
        input_tokens=meta.get("promptTokenCount", 0),
        output_tokens=meta.get("candidatesTokenCount", 0),
        thinking_tokens=meta.get("thoughtsTokenCount", 0),
    )
    candidates = data.get("candidates") or []
    if not candidates:
        reason = (data.get("promptFeedback") or {}).get("blockReason", "no candidates")
        raise LLMBadResponse(f"Gemini returned nothing ({reason})")

    candidate = candidates[0]
    content = candidate.get("content") or {"role": "model", "parts": []}
    parts = content.get("parts") or []
    # Thought summaries are marked `thought: true`; they're not part of the answer
    text = "".join(p["text"] for p in parts if "text" in p and not p.get("thought")) or None
    calls = [
        ToolCall(name=p["functionCall"]["name"], args=p["functionCall"].get("args") or {})
        for p in parts
        if "functionCall" in p
    ]
    finish = candidate.get("finishReason")
    if text is None and not calls:
        raise LLMBadResponse(f"Gemini returned an empty answer (finish reason: {finish})")

    return LLMResponse(
        text=text,
        tool_calls=calls,
        usage=usage,
        model=data.get("modelVersion") or model,
        finish_reason=finish,
        message=Message(role="model", text=text, tool_calls=calls, raw=content),
    )


def _error_for(response: httpx.Response) -> LLMError:
    try:
        error = response.json().get("error", {})
        detail = f"{error.get('status', '')}: {error.get('message', '')}".strip(": ")
    except ValueError:
        detail = response.text[:200]
    detail = detail[:300] or f"HTTP {response.status_code}"

    code = response.status_code
    if code == 429:
        return LLMRateLimited(f"Gemini rate limit or quota: {detail}")
    if code >= 500:
        return LLMServerError(f"Gemini server error {code}: {detail}")
    if code in (401, 403):
        return LLMUnavailable(f"Gemini rejected the API key: {detail}")
    # 400 / 404: our request or model name is wrong. Retrying won't help.
    return LLMError(f"Gemini request failed ({code}): {detail}")
