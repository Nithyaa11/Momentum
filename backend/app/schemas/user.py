from datetime import datetime
from typing import Annotated, Literal, Self
from zoneinfo import available_timezones

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    computed_field,
    field_validator,
    model_validator,
)

from app.models.enums import TimeOfDay
from app.schemas.common import PartialUpdate
from app.schemas.goal import Category, Title

WEEKDAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
Weekday = Literal["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
# Free minutes on a day: 0 (rest day) up to 12 hours
DayMinutes = Annotated[int, Field(ge=0, le=720)]


# Scanning the tz database is slow, so do it once
TIMEZONES = frozenset(available_timezones())


def _check_timezone(value: str) -> str:
    if value not in TIMEZONES:
        raise ValueError(f"unknown timezone '{value}' (expected e.g. 'Europe/London')")
    return value


Timezone = Annotated[str, AfterValidator(_check_timezone)]
Name = Annotated[str, Field(min_length=1, max_length=100)]


def _full_week(value: dict[Weekday, int]) -> dict[Weekday, int]:
    missing = [day for day in WEEKDAYS if day not in value]
    if missing:
        raise ValueError(f"availability is missing: {', '.join(missing)}")
    if sum(value.values()) == 0:
        raise ValueError("availability needs some free time on at least one day")
    return value


Availability = Annotated[dict[Weekday, DayMinutes], AfterValidator(_full_week)]


class UserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    timezone: str
    availability: dict[str, int]
    best_time_of_day: TimeOfDay | None
    onboarded_at: datetime | None

    @field_validator("availability")
    @classmethod
    def _weekday_order(cls, value: dict[str, int]) -> dict[str, int]:
        # JSONB doesn't keep key order, so put Monday..Sunday back in order for clients
        return {day: value[day] for day in WEEKDAYS if day in value}

    @computed_field
    @property
    def onboarded(self) -> bool:
        return self.onboarded_at is not None


class UserUpdate(PartialUpdate):
    """Settings changes after onboarding. Only the fields sent are changed."""

    non_nullable = ("name", "timezone", "availability")

    name: Name | None = None
    timezone: Timezone | None = None
    availability: Availability | None = None
    best_time_of_day: TimeOfDay | None = None


class OnboardingGoal(BaseModel):
    title: Title
    category: Category


class OnboardingIn(BaseModel):
    """Everything the welcome flow collects, saved in one go."""

    name: Name
    timezone: Timezone
    availability: Availability
    best_time_of_day: TimeOfDay
    goals: list[OnboardingGoal] = Field(min_length=1, max_length=3)

    @model_validator(mode="after")
    def _distinct_goals(self) -> Self:
        titles = [goal.title.strip().lower() for goal in self.goals]
        if len(titles) != len(set(titles)):
            raise ValueError("each goal needs a different title")
        return self
