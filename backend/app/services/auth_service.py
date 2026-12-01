from __future__ import annotations

import os
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import Depends, Header, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.db_models import User

JWT_SECRET = os.getenv("JWT_SECRET", "fasalrakshak-local-dev-secret-2026")
JWT_ALGORITHM = "HS256"
JWT_EXPIRY_HOURS = 24 * 7


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except Exception:
        return False


def create_access_token(user_id: int, email: str) -> str:
    payload = {
        "sub": str(user_id),
        "email": email,
        "exp": datetime.now(timezone.utc) + timedelta(hours=JWT_EXPIRY_HOURS),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def _decode_token_user(authorization: str | None, db: Session) -> User | None:
    if not authorization or not authorization.lower().startswith("bearer "):
        return None
    token = authorization.split(" ", 1)[1].strip()
    if not token:
        return None
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        user_id = int(payload.get("sub", 0))
    except Exception:
        return None
    return db.query(User).filter(User.id == user_id).first()


def get_current_user(
    authorization: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> User:
    user = _decode_token_user(authorization, db)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid or missing authentication token.")
    return user


def get_optional_user(
    authorization: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> User | None:
    return _decode_token_user(authorization, db)


def seed_demo_user(db: Session) -> None:
    demo_email = "farmer@fasalrakshak.in"
    existing = db.query(User).filter(User.email == demo_email).first()
    if not existing:
        demo_user = User(
            email=demo_email,
            full_name="Ramesh Gowda (Demo Farmer)",
            password_hash=hash_password("farmer123"),
        )
        db.add(demo_user)
        db.commit()
