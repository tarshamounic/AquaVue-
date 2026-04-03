import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import uuid4

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy.orm import Session

from app.config import settings
from app.models.station import ActivityLog, User
from db.database import get_db

ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 8
security = HTTPBearer(auto_error=False)
pwd_context = CryptContext(schemes=["pbkdf2_sha256"], deprecated="auto")
VALID_ROLES = {"farmer", "policymaker", "researcher"}
STORE_PATH = Path(__file__).resolve().parents[2] / "auth_store.json"
_legacy_store_checked = False


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: "UserRead"


class UserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    full_name: str
    email: str
    role: str
    avatar_url: str | None = None
    dashboard_preference: str
    email_notifications: bool
    alert_digest: str
    is_active: bool
    last_login_at: datetime | None = None
    created_at: datetime


class SignupRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: str
    password: str
    role: str
    avatar_url: str | None = None

    @field_validator("role")
    @classmethod
    def validate_role(cls, value: str) -> str:
        value = value.strip().lower()
        if value not in VALID_ROLES:
            raise ValueError("Role must be farmer, policymaker, or researcher")
        return value

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        value = value.strip().lower()
        if "@" not in value or "." not in value.split("@")[-1]:
            raise ValueError("Please provide a valid email address")
        return value

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        if len(value) < 8:
            raise ValueError("Password must be at least 8 characters long")
        if value.lower() == value or value.upper() == value:
            raise ValueError("Password must include both uppercase and lowercase letters")
        if not any(ch.isdigit() for ch in value):
            raise ValueError("Password must include at least one number")
        if not any(not ch.isalnum() for ch in value):
            raise ValueError("Password must include at least one special character")
        return value


class LoginRequest(BaseModel):
    email: str
    password: str

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        value = value.strip().lower()
        if "@" not in value or "." not in value.split("@")[-1]:
            raise ValueError("Please provide a valid email address")
        return value


class TokenPayload(BaseModel):
    sub: str
    role: str
    exp: int


class ProfileUpdateRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: str
    avatar_url: str | None = None

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        value = value.strip().lower()
        if "@" not in value or "." not in value.split("@")[-1]:
            raise ValueError("Please provide a valid email address")
        return value


class SettingsUpdateRequest(BaseModel):
    dashboard_preference: str
    email_notifications: bool
    alert_digest: str

    @field_validator("dashboard_preference")
    @classmethod
    def validate_dashboard_preference(cls, value: str) -> str:
        value = value.strip().lower()
        if value not in {"map", "workspace", "districts", "alerts", "ranking", "about"}:
            raise ValueError("Dashboard preference must be map, workspace, districts, alerts, ranking, or about")
        return value

    @field_validator("alert_digest")
    @classmethod
    def validate_alert_digest(cls, value: str) -> str:
        value = value.strip().lower()
        if value not in {"instant", "daily", "weekly"}:
            raise ValueError("Alert digest must be instant, daily, or weekly")
        return value


class ActivityRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    action: str
    description: str
    created_at: datetime


def _parse_datetime(value: str | None) -> datetime | None:
    if not value:
        return None
    return datetime.fromisoformat(value)


def ensure_legacy_auth_store_migrated(db: Session) -> None:
    global _legacy_store_checked

    if _legacy_store_checked or not STORE_PATH.exists():
        return

    payload = json.loads(STORE_PATH.read_text(encoding="utf-8"))
    users = payload.get("users", [])
    activities = payload.get("activities", [])

    for raw_user in users:
        email = (raw_user.get("email") or "").strip().lower()
        if not email:
            continue
        existing = db.query(User).filter(User.email == email).first()
        if existing:
            continue

        db.add(
            User(
                id=raw_user.get("id") or str(uuid4()),
                full_name=(raw_user.get("full_name") or "AquaVue User").strip(),
                email=email,
                password_hash=raw_user.get("password_hash") or "",
                role=(raw_user.get("role") or "farmer").strip().lower(),
                avatar_url=(raw_user.get("avatar_url") or "").strip() or None,
                dashboard_preference=(raw_user.get("dashboard_preference") or "workspace").strip().lower(),
                email_notifications=bool(raw_user.get("email_notifications", True)),
                alert_digest=(raw_user.get("alert_digest") or "daily").strip().lower(),
                is_active=bool(raw_user.get("is_active", True)),
                last_login_at=_parse_datetime(raw_user.get("last_login_at")),
                created_at=_parse_datetime(raw_user.get("created_at")) or datetime.now(timezone.utc),
            )
        )

    db.flush()

    for raw_activity in activities:
        activity_id = raw_activity.get("id")
        user_id = raw_activity.get("user_id")
        if not activity_id or not user_id:
            continue
        existing = db.query(ActivityLog).filter(ActivityLog.id == activity_id).first()
        if existing:
            continue
        if not db.query(User).filter(User.id == user_id).first():
            continue

        db.add(
            ActivityLog(
                id=activity_id,
                user_id=user_id,
                action=(raw_activity.get("action") or "activity").strip(),
                description=(raw_activity.get("description") or "").strip() or "Legacy activity import",
                created_at=_parse_datetime(raw_activity.get("created_at")) or datetime.now(timezone.utc),
            )
        )

    db.flush()
    _legacy_store_checked = True


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def create_access_token(user: User) -> str:
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    payload = {
        "sub": user.id,
        "role": user.role,
        "exp": expires_at,
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=ALGORITHM)


def build_auth_response(user: User) -> AuthResponse:
    return AuthResponse(
        access_token=create_access_token(user),
        expires_in=ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=UserRead.model_validate(user),
    )


def get_user_by_email(db: Session, email: str) -> User | None:
    ensure_legacy_auth_store_migrated(db)
    return db.query(User).filter(User.email == email.strip().lower()).first()


def get_user_by_id(db: Session, user_id: str) -> User | None:
    ensure_legacy_auth_store_migrated(db)
    return db.query(User).filter(User.id == user_id).first()


def log_activity(db: Session, user_id: str, action: str, description: str) -> ActivityLog:
    ensure_legacy_auth_store_migrated(db)
    activity = ActivityLog(
        id=str(uuid4()),
        user_id=user_id,
        action=action,
        description=description,
        created_at=datetime.now(timezone.utc),
    )
    db.add(activity)
    db.flush()
    return activity


def create_user(db: Session, payload: SignupRequest) -> User:
    if get_user_by_email(db, payload.email):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists")

    user = User(
        id=str(uuid4()),
        full_name=payload.full_name.strip(),
        email=payload.email.strip().lower(),
        password_hash=hash_password(payload.password),
        role=payload.role,
        avatar_url=(payload.avatar_url or "").strip() or None,
        dashboard_preference="workspace",
        email_notifications=True,
        alert_digest="daily",
        is_active=True,
        created_at=datetime.now(timezone.utc),
        updated_at=datetime.now(timezone.utc),
    )
    db.add(user)
    db.flush()
    log_activity(db, user.id, "signup", f"Created {user.role} account")
    return user


def authenticate_user(db: Session, email: str, password: str) -> User:
    user = get_user_by_email(db, email)
    if not user or not verify_password(password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User account is inactive")
    user.last_login_at = datetime.now(timezone.utc)
    user.updated_at = datetime.now(timezone.utc)
    db.flush()
    log_activity(db, user.id, "login", "Signed in to AquaVue")
    return user


def decode_token(token: str) -> TokenPayload:
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[ALGORITHM])
        return TokenPayload(**payload)
    except JWTError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token") from exc


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")

    payload = decode_token(credentials.credentials)
    user = get_user_by_id(db, payload.sub)
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User session is no longer valid")
    return user


def require_roles(*roles: str):
    allowed = set(roles)

    def dependency(user: User = Depends(get_current_user)) -> User:
        if user.role not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"This action requires one of these roles: {', '.join(sorted(allowed))}",
            )
        return user

    return dependency


def require_any_authenticated_user(user: User = Depends(get_current_user)) -> User:
    return user


def update_profile(db: Session, user: User, payload: ProfileUpdateRequest) -> User:
    existing = get_user_by_email(db, payload.email)
    if existing and existing.id != user.id:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Another account already uses that email")

    user.full_name = payload.full_name.strip()
    user.email = payload.email.strip().lower()
    user.avatar_url = (payload.avatar_url or "").strip() or None
    user.updated_at = datetime.now(timezone.utc)
    db.flush()
    log_activity(db, user.id, "profile_update", "Updated profile details")
    return user


def update_settings(db: Session, user: User, payload: SettingsUpdateRequest) -> User:
    user.dashboard_preference = payload.dashboard_preference
    user.email_notifications = payload.email_notifications
    user.alert_digest = payload.alert_digest
    user.updated_at = datetime.now(timezone.utc)
    db.flush()
    log_activity(db, user.id, "settings_update", "Updated account settings")
    return user


def get_user_activity(db: Session, user: User, limit: int = 12) -> list[ActivityLog]:
    ensure_legacy_auth_store_migrated(db)
    return (
        db.query(ActivityLog)
        .filter(ActivityLog.user_id == user.id)
        .order_by(ActivityLog.created_at.desc())
        .limit(limit)
        .all()
    )


AuthResponse.model_rebuild()
