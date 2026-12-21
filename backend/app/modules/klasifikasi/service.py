"""Helper untuk memuat profil klasifikasi milik user.

Dipakai router upload (web + extension) supaya mode yang dipilih user
selalu berlaku, baik upload dari portal maupun dari ekstensi browser.
"""

from __future__ import annotations

import uuid
from typing import Optional

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.archive_engine import ClassificationProfile
from app.modules.klasifikasi import crud
from app.modules.klasifikasi.models import (
    DEFAULT_MIN_KEYWORD_PERCENT,
    MODE_KEYWORD,
    MODE_MODEL,
)


async def load_profile(
    db: AsyncSession, user_id: uuid.UUID
) -> ClassificationProfile:
    """Ambil profil klasifikasi user; defaultnya mode model sistem.

    Kalau tabel preferensi belum punya baris untuk user ini (atau tabelnya
    belum ada sama sekali — mis. migrasi belum dijalankan), fungsi ini
    tetap aman dan jatuh ke default.
    """
    try:
        settings_row = await crud.get_settings(db, user_id)
    except Exception:  # pragma: no cover - defensif bila tabel belum ada
        return ClassificationProfile()

    if settings_row is None:
        return ClassificationProfile()

    mode = settings_row.mode if settings_row.mode in (MODE_MODEL, MODE_KEYWORD) else MODE_MODEL
    min_pct = (
        settings_row.min_keyword_percent
        if settings_row.min_keyword_percent is not None
        else DEFAULT_MIN_KEYWORD_PERCENT
    )

    specs = []
    if mode == MODE_KEYWORD:
        try:
            specs = await crud.build_specs(db, user_id)
        except Exception:  # pragma: no cover - defensif bila tabel belum ada
            specs = []

    return ClassificationProfile(
        mode=mode,
        min_keyword_percent=min_pct,
        custom_categories=specs,
    )
