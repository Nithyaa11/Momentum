"""The one entry point the rest of the app uses to call an LLM.

    llm.generate(purpose="propose_plan", tier="strong", system=..., messages=[...])

It picks the model for the tier, retries rate limits and server errors with backoff,
and records every call (tokens, time, cost, errors) through a UsageRecorder.
"""

import logging
import time
from collections.abc import Callable
from dataclasses import dataclass
from decimal import Decimal
from typing import Any, Protocol

from sqlalchemy.orm import Session

from app.config import Settings
from app.llm.errors import LLMError, LLMUnavailable
from app.llm.pricing import estimate_cost
from app.llm.types import LLMResponse, Message, Tier, ToolSpec, Usage
from app.models import LlmCall

logger = logging.getLogger("momentum.llm")


class LLMProvider(Protocol):
    name: str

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
    ) -> LLMResponse: ...


@dataclass(frozen=True)
class CallRecord:
    purpose: str
    provider: str
    tier: Tier
    model: str
    success: bool
    attempts: int
    latency_ms: int
    usage: Usage
    cost_usd: Decimal | None
    error: str | None = None
    user_id: int | None = None


class UsageRecorder(Protocol):
    def record(self, call: CallRecord) -> None: ...


class DbUsageRecorder:
    """Saves each call to `llm_calls` in its own session, so logging never depends on
    (or commits) the caller's transaction, and a logging failure never breaks a request."""

    def __init__(self, session_factory: Callable[[], Session]) -> None:
        self._session_factory = session_factory

    def record(self, call: CallRecord) -> None:
        try:
            with self._session_factory() as session:
                session.add(
                    LlmCall(
                        user_id=call.user_id,
                        purpose=call.purpose,
                        provider=call.provider,
                        tier=call.tier,
                        model=call.model,
                        success=call.success,
                        error=call.error[:300] if call.error else None,
                        attempts=call.attempts,
                        input_tokens=call.usage.input_tokens,
                        output_tokens=call.usage.output_tokens,
                        thinking_tokens=call.usage.thinking_tokens,
                        latency_ms=call.latency_ms,
                        cost_usd=call.cost_usd,
                    )
                )
                session.commit()
        except Exception:
            logger.exception("could not save LLM usage record")


class LLMClient:
    def __init__(
        self,
        provider: LLMProvider | None,
        *,
        cheap_model: str,
        strong_model: str,
        recorder: UsageRecorder,
        max_retries: int = 2,
        sleep: Callable[[float], None] = time.sleep,  # tests pass a no-op
    ) -> None:
        self._provider = provider
        self._models: dict[Tier, str] = {"cheap": cheap_model, "strong": strong_model}
        self._recorder = recorder
        self._max_retries = max_retries
        self._sleep = sleep

    @property
    def available(self) -> bool:
        return self._provider is not None

    def model_for(self, tier: Tier) -> str:
        return self._models[tier]

    def generate(
        self,
        *,
        purpose: str,
        tier: Tier,
        messages: list[Message],
        system: str | None = None,
        tools: list[ToolSpec] | None = None,
        json_schema: dict[str, Any] | None = None,
        temperature: float | None = None,
        max_output_tokens: int | None = None,
        user_id: int | None = None,
    ) -> LLMResponse:
        model = self._models[tier]
        provider_name = self._provider.name if self._provider else "none"
        started = time.perf_counter()
        attempts = 0

        def record(success: bool, usage: Usage = Usage(), error: str | None = None) -> None:
            latency_ms = round((time.perf_counter() - started) * 1000)
            cost = estimate_cost(model, usage) if success else None
            self._recorder.record(
                CallRecord(
                    purpose=purpose,
                    provider=provider_name,
                    tier=tier,
                    model=model,
                    success=success,
                    attempts=attempts,
                    latency_ms=latency_ms,
                    usage=usage,
                    cost_usd=cost,
                    error=error,
                    user_id=user_id,
                )
            )
            logger.info(
                "llm %s purpose=%s tier=%s model=%s attempts=%d in=%d out=%d think=%d ms=%d cost=%s%s",
                "ok" if success else "failed",
                purpose,
                tier,
                model,
                attempts,
                usage.input_tokens,
                usage.output_tokens,
                usage.thinking_tokens,
                latency_ms,
                cost if cost is not None else "-",
                f" error={error}" if error else "",
            )

        if self._provider is None:
            record(False, error="no API key configured")
            raise LLMUnavailable("No LLM API key configured (set GEMINI_API_KEY)")

        while True:
            attempts += 1
            try:
                response = self._provider.generate(
                    model=model,
                    system=system,
                    messages=messages,
                    tools=tools,
                    json_schema=json_schema,
                    temperature=temperature,
                    max_output_tokens=max_output_tokens,
                )
            except LLMError as exc:
                if exc.retryable and attempts <= self._max_retries:
                    self._sleep(0.5 * 2 ** (attempts - 1))  # 0.5s, 1s, 2s…
                    continue
                record(False, error=str(exc))
                raise
            record(True, response.usage)
            return response


def build_llm_client(settings: Settings, session_factory: Callable[[], Session]) -> LLMClient:
    from app.llm.gemini import GeminiProvider

    provider = (
        GeminiProvider(settings.gemini_api_key, timeout=settings.llm_timeout_seconds)
        if settings.gemini_api_key
        else None
    )
    return LLMClient(
        provider,
        cheap_model=settings.llm_cheap_model,
        strong_model=settings.llm_strong_model,
        recorder=DbUsageRecorder(session_factory),
        max_retries=settings.llm_max_retries,
    )
