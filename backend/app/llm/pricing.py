"""Estimated cost per call.

USD per 1 million tokens at paid-tier prices: (input, output). Thinking tokens are billed
as output. The free tier costs nothing, but logging the paid-tier equivalent shows what
the app would cost at scale.

Prices change and new models appear, so this starts empty on purpose rather than
guessing: copy the current numbers from https://ai.google.dev/pricing for the models in
settings (llm_cheap_model / llm_strong_model). Calls to unpriced models still log tokens,
with cost left empty.
"""

from decimal import Decimal

from app.llm.types import Usage

PRICES_PER_MILLION: dict[str, tuple[Decimal, Decimal]] = {
    # "gemini-3.5-flash-lite": (Decimal("0.00"), Decimal("0.00")),
}


def estimate_cost(model: str, usage: Usage) -> Decimal | None:
    # Responses can name a dated version (e.g. "gemini-x-flash-001"); match the longest prefix
    match = max((m for m in PRICES_PER_MILLION if model.startswith(m)), key=len, default=None)
    if match is None:
        return None
    price_in, price_out = PRICES_PER_MILLION[match]
    billed_out = usage.output_tokens + usage.thinking_tokens
    cost = (usage.input_tokens * price_in + billed_out * price_out) / Decimal(1_000_000)
    return cost.quantize(Decimal("0.000001"))
