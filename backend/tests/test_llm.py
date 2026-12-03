"""LLM client, Gemini mapping, retries and usage logging. No network: a fake provider
and httpx.MockTransport stand in for Gemini."""

import json
from decimal import Decimal

import httpx
import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.llm import (
    CallRecord,
    DbUsageRecorder,
    LLMClient,
    LLMError,
    LLMRateLimited,
    LLMResponse,
    LLMUnavailable,
    Message,
    ToolCall,
    ToolSpec,
    Usage,
)
from app.llm import pricing
from app.llm.errors import LLMBadResponse, LLMServerError
from app.llm.gemini import GeminiProvider
from app.models import LlmCall

# ---------- Fakes ----------


class FakeProvider:
    """Plays back a script: each item is an LLMResponse to return or an exception to raise."""

    name = "fake"

    def __init__(self, *script):
        self.script = list(script)
        self.calls: list[dict] = []

    def generate(self, **kwargs):
        # Snapshot the conversation: the caller keeps appending to the same list
        self.calls.append({**kwargs, "messages": list(kwargs["messages"])})
        step = self.script.pop(0)
        if isinstance(step, Exception):
            raise step
        return step


class ListRecorder:
    def __init__(self):
        self.records: list[CallRecord] = []

    def record(self, call: CallRecord) -> None:
        self.records.append(call)


def answer(text="ok", usage=Usage(10, 5, 2)) -> LLMResponse:
    return LLMResponse(
        text=text,
        tool_calls=[],
        usage=usage,
        model="m",
        finish_reason="STOP",
        message=Message(role="model", text=text),
    )


def make_client(provider, recorder=None, **kwargs) -> tuple[LLMClient, ListRecorder, list]:
    recorder = recorder or ListRecorder()
    sleeps: list[float] = []
    client = LLMClient(
        provider,
        cheap_model="cheap-model",
        strong_model="strong-model",
        recorder=recorder,
        sleep=sleeps.append,
        **kwargs,
    )
    return client, recorder, sleeps


def ask(client: LLMClient, tier="cheap") -> LLMResponse:
    return client.generate(purpose="test", tier=tier, messages=[Message.user("hi")])


# ---------- Client: routing, retries, logging ----------


def test_routes_tiers_to_models_and_records_usage() -> None:
    provider = FakeProvider(answer(), answer())
    client, recorder, _ = make_client(provider)

    ask(client, "cheap")
    ask(client, "strong")

    assert [c["model"] for c in provider.calls] == ["cheap-model", "strong-model"]
    first = recorder.records[0]
    assert first.success and first.attempts == 1 and first.tier == "cheap"
    assert first.usage == Usage(10, 5, 2)
    assert first.provider == "fake" and first.purpose == "test"


def test_retries_rate_limits_with_backoff() -> None:
    provider = FakeProvider(LLMRateLimited("slow down"), LLMServerError("oops"), answer("fine"))
    client, recorder, sleeps = make_client(provider, max_retries=2)

    assert ask(client).text == "fine"
    assert sleeps == [0.5, 1.0]
    assert recorder.records[-1].success and recorder.records[-1].attempts == 3


def test_gives_up_after_max_retries_and_records_the_failure() -> None:
    provider = FakeProvider(*[LLMRateLimited("quota")] * 3)
    client, recorder, _ = make_client(provider, max_retries=2)

    with pytest.raises(LLMRateLimited):
        ask(client)
    record = recorder.records[-1]
    assert not record.success and record.attempts == 3 and "quota" in record.error
    assert record.cost_usd is None


def test_does_not_retry_bad_requests() -> None:
    provider = FakeProvider(LLMError("bad schema"), answer())
    client, recorder, sleeps = make_client(provider)

    with pytest.raises(LLMError):
        ask(client)
    assert sleeps == [] and len(provider.calls) == 1


def test_without_a_key_it_is_unavailable_but_still_logged() -> None:
    client, recorder, _ = make_client(None)

    assert client.available is False
    with pytest.raises(LLMUnavailable):
        ask(client)
    assert recorder.records[-1].error == "no API key configured"


def test_db_recorder_saves_a_row(db: Session) -> None:
    factory = sessionmaker(bind=db.connection(), join_transaction_mode="create_savepoint")
    client, _, _ = make_client(FakeProvider(answer()), recorder=DbUsageRecorder(factory))

    client.generate(purpose="propose_plan", tier="strong", messages=[Message.user("hi")])

    row = db.scalar(select(LlmCall).order_by(LlmCall.id.desc()))
    assert (row.purpose, row.tier, row.model, row.success) == (
        "propose_plan",
        "strong",
        "strong-model",
        True,
    )
    assert (row.input_tokens, row.output_tokens, row.thinking_tokens) == (10, 5, 2)


def test_db_recorder_never_breaks_the_call() -> None:
    def broken_session():
        raise RuntimeError("database down")

    client, _, _ = make_client(FakeProvider(answer("still fine")), DbUsageRecorder(broken_session))

    assert ask(client).text == "still fine"


def test_cost_estimate(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        pricing, "PRICES_PER_MILLION", {"gemini-x": (Decimal("0.10"), Decimal("0.40"))}
    )
    usage = Usage(input_tokens=1_000_000, output_tokens=500_000, thinking_tokens=500_000)

    assert pricing.estimate_cost("gemini-x-001", usage) == Decimal("0.500000")  # 0.10 + 0.40
    assert pricing.estimate_cost("unknown-model", usage) is None


# ---------- Gemini mapping (no network) ----------


def gemini(handler) -> GeminiProvider:
    return GeminiProvider("test-key", transport=httpx.MockTransport(handler))


def reply(parts, usage=None, finish="STOP", status=200):
    body = {
        "candidates": [{"content": {"role": "model", "parts": parts}, "finishReason": finish}],
        "usageMetadata": usage
        or {"promptTokenCount": 12, "candidatesTokenCount": 3, "thoughtsTokenCount": 4},
        "modelVersion": "gemini-test-001",
    }
    return httpx.Response(status, json=body)


def test_gemini_builds_the_request() -> None:
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["key"] = request.headers["x-goog-api-key"]
        seen["body"] = json.loads(request.content)
        return reply([{"text": "{}"}])

    tool = ToolSpec("get_tasks", "List open tasks", {"type": "object", "properties": {}})
    gemini(handler).generate(
        model="gemini-test",
        system="Be brief.",
        messages=[Message.user("plan my day")],
        tools=[tool],
        json_schema={"type": "object"},
        temperature=0.2,
        max_output_tokens=500,
    )

    assert seen["url"].endswith("/v1beta/models/gemini-test:generateContent")
    assert "key=" not in seen["url"] and seen["key"] == "test-key"
    body = seen["body"]
    assert body["systemInstruction"] == {"parts": [{"text": "Be brief."}]}
    assert body["contents"] == [{"role": "user", "parts": [{"text": "plan my day"}]}]
    assert body["tools"][0]["functionDeclarations"][0]["name"] == "get_tasks"
    assert body["generationConfig"] == {
        "temperature": 0.2,
        "maxOutputTokens": 500,
        "responseMimeType": "application/json",
        "responseJsonSchema": {"type": "object"},
    }


def test_gemini_parses_text_usage_and_skips_thoughts() -> None:
    provider = gemini(lambda _: reply([{"text": "thinking…", "thought": True}, {"text": "Hi"}]))

    response = provider.generate(model="m", system=None, messages=[Message.user("hi")])

    assert response.text == "Hi"
    assert response.usage == Usage(input_tokens=12, output_tokens=3, thinking_tokens=4)
    assert response.model == "gemini-test-001"


def test_gemini_tool_calls_round_trip() -> None:
    bodies = []
    call_part = {"functionCall": {"name": "get_tasks", "args": {"goal": 1}}, "thoughtSignature": "sig"}

    def handler(request: httpx.Request) -> httpx.Response:
        bodies.append(json.loads(request.content))
        return reply([call_part]) if len(bodies) == 1 else reply([{"text": "done"}])

    provider = gemini(handler)
    first = provider.generate(model="m", system=None, messages=[Message.user("go")])
    assert [(c.name, c.args) for c in first.tool_calls] == [("get_tasks", {"goal": 1})]

    provider.generate(
        model="m",
        system=None,
        messages=[
            Message.user("go"),
            first.message,
            Message.tool("get_tasks", {"tasks": []}),
        ],
    )
    sent = bodies[1]["contents"]
    assert sent[1] == {"role": "model", "parts": [call_part]}  # signature sent back untouched
    assert sent[2]["parts"][0]["functionResponse"] == {
        "name": "get_tasks",
        "response": {"tasks": []},
    }


@pytest.mark.parametrize(
    ("status", "error"),
    [
        (429, LLMRateLimited),
        (503, LLMServerError),
        (403, LLMUnavailable),
        (400, LLMError),
    ],
)
def test_gemini_maps_http_errors(status: int, error: type[Exception]) -> None:
    provider = gemini(
        lambda _: httpx.Response(status, json={"error": {"status": "X", "message": "nope"}})
    )
    with pytest.raises(error) as caught:
        provider.generate(model="m", system=None, messages=[Message.user("hi")])
    assert type(caught.value) is error
    assert caught.value.retryable == (status in (429, 503))


def test_gemini_network_failure_is_unavailable() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("no route", request=request)

    with pytest.raises(LLMUnavailable):
        gemini(handler).generate(model="m", system=None, messages=[Message.user("hi")])


def test_gemini_empty_or_blocked_answers_are_bad_responses() -> None:
    blocked = gemini(
        lambda _: httpx.Response(200, json={"promptFeedback": {"blockReason": "SAFETY"}})
    )
    with pytest.raises(LLMBadResponse, match="SAFETY"):
        blocked.generate(model="m", system=None, messages=[Message.user("hi")])

    empty = gemini(lambda _: reply([], finish="MAX_TOKENS"))
    with pytest.raises(LLMBadResponse, match="MAX_TOKENS"):
        empty.generate(model="m", system=None, messages=[Message.user("hi")])


def test_gemini_sends_parallel_tool_results_in_one_turn() -> None:
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["body"] = json.loads(request.content)
        return reply([{"text": "ok"}])

    tool = ToolSpec("a", "A", {"type": "object", "properties": {}})
    gemini(handler).generate(
        model="m",
        system=None,
        tools=[tool],
        messages=[
            Message.user("go"),
            Message(role="model", tool_calls=[ToolCall("a", {}), ToolCall("b", {})]),
            Message.tool("a", {"x": 1}),
            Message.tool("b", {"y": 2}),
        ],
    )

    contents = seen["body"]["contents"]
    assert len(contents) == 3
    assert [p["functionResponse"]["name"] for p in contents[2]["parts"]] == ["a", "b"]
    declaration = seen["body"]["tools"][0]["functionDeclarations"][0]
    assert declaration["parametersJsonSchema"] == {"type": "object", "properties": {}}
