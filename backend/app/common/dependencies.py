"""Dependency injection + auth sesuai PRD.

JWT (web) dan API Key (ekstensi) keduanya menghasilkan ``CurrentUser``
dengan field ``auth_method`` sehingga router bisa membedakan sumber
upload. Lookup user dari DB dilakukan SETIAP request (tanpa cache
in-memory) supaya perubahan email / deactivation langsung berlaku.
"""

from __future__ import annotations

import uuid as _uuid
from dataclasses import dataclass
from typing import AsyncGenerator, Optional

import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import AsyncSessionLocal
from app.core.security import decode_access_token
from app.core.config import settings
from app.modules.dokumen import crud as user_crud
from app.modules.dokumen import models as m

security = HTTPBearer(auto_error=False)


@dataclass
class CurrentUser:
    user_id: str
    email: str
    auth_method: str  # "jwt" | "api_key"


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        yield session


async def _resolve_user(db: AsyncSession, identifier: str) -> Optional[m.User]:
    """Cari user by UUID atau email. Dipakai oleh JWT path (sub = UUID)."""
    try:
        uid = _uuid.UUID(identifier)
        return await user_crud.get_user_by_id(db, uid)
    except (ValueError, TypeError):
        return await user_crud.get_user_by_email(db, identifier)


async def get_current_user(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
    db: AsyncSession = Depends(get_db),
) -> CurrentUser:
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token tidak ada",
            headers={"WWW-Authenticate": "Bearer"},
        )
    token = credentials.credentials

    # 1) Coba decode sebagai JWT dulu.
    try:
        payload = decode_access_token(token)
        identifier = payload.get("sub") or payload.get("email")
        if not identifier:
            raise HTTPException(status_code=401, detail="Token tidak valid")
        user = await _resolve_user(db, identifier)
        if not user or not user.is_active:
            raise HTTPException(status_code=401, detail="User tidak aktif")
        return CurrentUser(
            user_id=str(user.id),
            email=user.email,
            auth_method="jwt",
        )
    except HTTPException:
        raise
    except (ValueError, jwt.InvalidTokenError):
        # 2) Bukan JWT valid — coba API Key (plain text di-prefix ``apk_``).
        # Catatan: jwt.InvalidTokenError menangkap DecodeError (format JWT
        # salah seperti "apk_xxx" tanpa dot), ExpiredSignatureError, dll.
        # tanpa ini request dari ekstensi (yang kirim API key, bukan JWT)
        # akan jatuh ke 500 bukan 401.
        api_key = await user_crud.find_active_api_key(db, token)
        if not api_key:
            raise HTTPException(status_code=401, detail="Token / API key tidak valid")
        user = await user_crud.get_user_by_id(db, api_key.id_user)
        if not user or not user.is_active:
            raise HTTPException(status_code=401, detail="User tidak aktif")
        await user_crud.touch_api_key(db, api_key.id_api_key)
        return CurrentUser(
            user_id=str(user.id),
            email=user.email,
            auth_method="api_key",
        )


async def require_web_user(
    current: CurrentUser = Depends(get_current_user),
) -> CurrentUser:
    if current.auth_method != "jwt":
        raise HTTPException(
            status_code=403,
            detail="Endpoint ini hanya untuk user web (perlu JWT login)",
        )
    return current


async def require_admin(
    current: CurrentUser = Depends(get_current_user),
) -> CurrentUser:
    """Gate berbasis env var ``ADMIN_EMAILS``.

    Berbeda dengan ``require_web_user`` (yang membedakan JWT vs API key),
    gate ini cek keanggotaan email user di list admin. List kosong → 503
    (gate belum dikonfigurasi). Email tidak cocok → 403.

    Dipakai oleh semua endpoint ``/api/admin/*``. Tidak ada cache in-memory
    supaya perubahan ``ADMIN_EMAILS`` env langsung berlaku setelah restart
    service (atau kalau service baca env per-request via validator).
    """
    admin_emails = settings.ADMIN_EMAILS
    if not admin_emails:
        raise HTTPException(
            status_code=503,
            detail="Admin gate belum dikonfigurasi. Set env ADMIN_EMAILS di server.",
        )
    if current.email.lower() not in admin_emails:
        raise HTTPException(
            status_code=403,
            detail="Akses admin ditolak untuk akun ini.",
        )
    return current
