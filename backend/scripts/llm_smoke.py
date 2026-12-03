"""Make two tiny real LLM calls and show what was logged. Uses GEMINI_API_KEY from .env.

    uv run python -m scripts.llm_smoke

Checks: the key works, both configured models exist, structured JSON output works,
and usage lands in the llm_calls table. Sends only the fixed prompts below.
"""

import json
import sys

from sqlalchemy import select

from app.config import get_settings
from app.db import SessionLocal
from app.llm import LLMError, Message, build_llm_client
from app.models import LlmCall


def main() -> None:
    settings = get_settings()
    llm = build_llm_client(settings, SessionLocal)
    if not llm.available:
        sys.exit("No GEMINI_API_KEY in backend/.env")

    try:
        plain = llm.generate(
            purpose="smoke_test",
            tier="cheap",
            messages=[Message.user("Reply with exactly one word: ready")],
            max_output_tokens=50,
        )
        print(f"cheap  ({llm.model_for('cheap')}): {plain.text!r}")

        structured = llm.generate(
            purpose="smoke_test",
            tier="strong",
            system="You estimate how long small study tasks take.",
            messages=[Message.user("How many minutes to practice 3 SQL JOIN queries?")],
            json_schema={
                "type": "object",
                "properties": {"minutes": {"type": "integer"}, "why": {"type": "string"}},
                "required": ["minutes", "why"],
            },
        )
        print(f"strong ({llm.model_for('strong')}): {json.loads(structured.text)}")
    except LLMError as exc:
        print(f"LLM call failed: {type(exc).__name__}: {exc}")

    with SessionLocal() as db:
        rows = db.scalars(select(LlmCall).order_by(LlmCall.id.desc()).limit(2)).all()
    print("\nLogged in llm_calls:")
    for r in reversed(rows):
        print(
            f"  {r.tier:6} {r.model:24} ok={r.success} attempts={r.attempts} "
            f"in={r.input_tokens} out={r.output_tokens} think={r.thinking_tokens} "
            f"{r.latency_ms} ms cost={r.cost_usd if r.cost_usd is not None else '-'}"
            + (f" error={r.error}" if r.error else "")
        )


if __name__ == "__main__":
    main()
