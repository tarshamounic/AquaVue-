from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.services.auth import (
    ActivityRead,
    AuthResponse,
    LoginRequest,
    ProfileUpdateRequest,
    SettingsUpdateRequest,
    SignupRequest,
    UserRead,
    authenticate_user,
    build_auth_response,
    create_user,
    get_user_activity,
    get_current_user,
    log_activity,
    update_profile,
    update_settings,
)
from db.database import get_db

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/signup", response_model=AuthResponse)
def signup(payload: SignupRequest, db: Session = Depends(get_db)):
    user = create_user(db, payload)
    return build_auth_response(user)


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = authenticate_user(db, payload.email, payload.password)
    return build_auth_response(user)


@router.get("/me", response_model=UserRead)
def me(user=Depends(get_current_user)):
    return user


@router.patch("/profile", response_model=UserRead)
def patch_profile(payload: ProfileUpdateRequest, user=Depends(get_current_user), db: Session = Depends(get_db)):
    return update_profile(db, user, payload)


@router.patch("/settings", response_model=UserRead)
def patch_settings(payload: SettingsUpdateRequest, user=Depends(get_current_user), db: Session = Depends(get_db)):
    return update_settings(db, user, payload)


@router.get("/activity", response_model=list[ActivityRead])
def activity(user=Depends(get_current_user), db: Session = Depends(get_db)):
    return get_user_activity(db, user)


@router.post("/logout")
def logout(user=Depends(get_current_user), db: Session = Depends(get_db)):
    log_activity(db, user.id, "logout", "Signed out of AquaVue")
    return {"message": "Logged out. Remove the JWT on the client to end the session."}
