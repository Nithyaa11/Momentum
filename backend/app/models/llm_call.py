from decimal import Decimal

from sqlalchemy import ForeignKey, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.base import TimestampMixin


class LlmCall(TimestampMixin, Base):
    """One logical LLM request (retries included): what it was for, which model,
    tokens, time and estimated cost. Used to watch spend and tune prompts."""

    __tablename__ = "llm_calls"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    purpose: Mapped[str] = mapped_column(String(50))  # e.g. "goal_breakdown", "propose_plan"
    provider: Mapped[str] = mapped_column(String(20))
    tier: Mapped[str] = mapped_column(String(10))  # "cheap" | "strong"
    model: Mapped[str] = mapped_column(String(100))
    success: Mapped[bool]
    error: Mapped[str | None] = mapped_column(String(300))
    attempts: Mapped[int] = mapped_column(default=1)
    input_tokens: Mapped[int] = mapped_column(default=0)
    output_tokens: Mapped[int] = mapped_column(default=0)
    thinking_tokens: Mapped[int] = mapped_column(default=0)
    latency_ms: Mapped[int] = mapped_column(default=0)
    # Estimated, at paid-tier prices; null when we have no price for the model
    cost_usd: Mapped[Decimal | None] = mapped_column(Numeric(10, 6))
