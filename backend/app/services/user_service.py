from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.models import Goal, User
from app.schemas.user import OnboardingIn, UserUpdate
from app.services.errors import ConflictError


def update_me(db: Session, user: User, data: UserUpdate) -> User:
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(user, field, value)
    db.commit()
    db.refresh(user)
    return user


def complete_onboarding(db: Session, user: User, data: OnboardingIn) -> User:
    """Saves the profile and first goals together, so a half-finished welcome flow
    never leaves partial data behind."""
    if user.onboarded_at is not None:
        # Also protects against a double-tap creating the goals twice
        raise ConflictError("Onboarding is already complete; change settings with PATCH /api/me")

    user.name = data.name
    user.timezone = data.timezone
    user.availability = data.availability
    user.best_time_of_day = data.best_time_of_day
    user.onboarded_at = datetime.now(UTC)
    for goal in data.goals:
        db.add(Goal(user_id=user.id, title=goal.title.strip(), category=goal.category))

    db.commit()
    db.refresh(user)
    return user
