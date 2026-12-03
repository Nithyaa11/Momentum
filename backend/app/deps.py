from functools import lru_cache

from fastapi import Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import SessionLocal, get_db
from app.llm import LLMClient, build_llm_client
from app.models import User


def get_current_user(db: Session = Depends(get_db)) -> User:
    """V1 is single-user: everything belongs to the first user, created on first use.
    Replaced by real authentication in V1.1."""
    user = db.scalar(select(User).order_by(User.id).limit(1))
    if user is None:
        user = User(name="Me", availability={})
        db.add(user)
        db.commit()
    return user


@lru_cache
def get_llm_client() -> LLMClient:
    """One client for the app (reuses the HTTP connection). Tests override this dependency.
    Usage records go through their own sessions, never the request's."""
    return build_llm_client(get_settings(), SessionLocal)
