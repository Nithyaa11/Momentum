from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user
from app.models import User
from app.schemas.user import OnboardingIn, UserRead, UserUpdate
from app.services import user_service

router = APIRouter(prefix="/me", tags=["me"])


@router.get("", response_model=UserRead)
def get_me(user: User = Depends(get_current_user)):
    """The current user. `onboarded: false` means the app should show the welcome flow."""
    return user


@router.patch("", response_model=UserRead)
def update_me(
    data: UserUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    return user_service.update_me(db, user, data)


@router.post("/onboarding", response_model=UserRead)
def complete_onboarding(
    data: OnboardingIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    """Finish the welcome flow: profile, weekly availability and first goals in one call.
    409 if it was already completed."""
    return user_service.complete_onboarding(db, user, data)
