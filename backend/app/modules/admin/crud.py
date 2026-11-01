"""CRUD khusus endpoint admin.

Modul ini memuat query yang HANYA boleh diakses admin (lihat
``common/dependencies.require_admin``). Pola raw SQL via ``sqlalchemy.text()``
diadopsi dari ``app/modules/dokumen/crud.py::category_stats`` (line 462-477)
untuk agregat yang perlu JOIN multi-tabel.

Tidak ada perubahan skema DB — semua JOIN ke tabel existing
(``users_arsip``, ``dokumen``, ``api_keys``, ``labels``).
"""

from __future__ import annotations

import uuid as _uuid
from datetime import datetime
from typing import List, Optional, Tuple

from sqlalchemy import delete, func, or_, select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.dokumen import models as m


# ── User CRUD (admin-scope) ────────────────────────────────────────────
async def list_users(
    db: AsyncSession,
    skip: int = 0,
    limit: int = 50,
    search: Optional[str] = None,
) -> Tuple[List[m.User], int]:
    """List user dengan optional search by nama/email (case-insensitive).

    Return (rows, total). Total dihitung via ``COUNT(*)`` terpisah supaya
    pagination akurat walau ada filter search.
    """
    base = select(m.User)
    count_q = select(func.count()).select_from(m.User)
    if search:
        like = f"%{search.lower()}%"
        cond = or_(
            func.lower(m.User.nama).like(like),
            func.lower(m.User.email).like(like),
        )
        base = base.where(cond)
        count_q = count_q.where(cond)

    total = (await db.execute(count_q)).scalar_one()
    res = await db.execute(
        base.order_by(m.User.created_at.desc()).offset(skip).limit(limit)
    )
    return list(res.scalars().all()), int(total)


async def get_user_detail(
    db: AsyncSession, user_id: _uuid.UUID
) -> Optional[dict]:
    """User detail dengan COUNT(dokumen), COUNT(api_keys), MAX(waktu_upload).

    Return dict siap-convert ke ``UserDetail`` schema, atau ``None`` kalau
    user tidak ditemukan.
    """
    sql = text(
        """
        SELECT
            u.id, u.nama, u.email, u.is_active,
            u.kuota_penyimpanan_byte, u.penyimpanan_terpakai_byte,
            u.created_at,
            COALESCE(d_stats.doc_count, 0)        AS doc_count,
            COALESCE(k_stats.api_key_count, 0)   AS api_key_count,
            d_stats.last_upload_at
        FROM users_arsip u
        LEFT JOIN (
            SELECT id_user,
                   COUNT(*)              AS doc_count,
                   MAX(waktu_upload)     AS last_upload_at
            FROM dokumen
            WHERE is_deleted = false
            GROUP BY id_user
        ) d_stats ON d_stats.id_user = u.id
        LEFT JOIN (
            SELECT id_user, COUNT(*) AS api_key_count
            FROM api_keys
            GROUP BY id_user
        ) k_stats ON k_stats.id_user = u.id
        WHERE u.id = :uid
        """
    )
    row = (await db.execute(sql, {"uid": user_id})).first()
    if not row:
        return None
    return {
        "id": str(row.id),
        "nama": row.nama,
        "email": row.email,
        "is_active": row.is_active,
        "kuota_penyimpanan_byte": int(row.kuota_penyimpanan_byte),
        "penyimpanan_terpakai_byte": int(row.penyimpanan_terpakai_byte),
        "created_at": row.created_at,
        "doc_count": int(row.doc_count),
        "api_key_count": int(row.api_key_count),
        "last_upload_at": row.last_upload_at,
    }


async def update_user_quota(
    db: AsyncSession, user_id: _uuid.UUID, new_quota: int
) -> bool:
    res = await db.execute(
        update(m.User)
        .where(m.User.id == user_id)
        .values(kuota_penyimpanan_byte=new_quota)
    )
    return res.rowcount > 0


async def reset_user_storage(db: AsyncSession, user_id: _uuid.UUID) -> bool:
    """Set ``penyimpanan_terpakai_byte = 0``.

    Berguna kalau counter kumulatif drift dari jumlah byte file live
    (mis. setelah bug fix, atau cleanup manual). Tidak menyentuh data
    ``dokumen`` — call site bisa pertimbangkan recalc dari
    ``user_storage_breakdown`` dulu sebelum reset.
    """
    res = await db.execute(
        update(m.User)
        .where(m.User.id == user_id)
        .values(penyimpanan_terpakai_byte=0)
    )
    return res.rowcount > 0


async def update_user_password(
    db: AsyncSession, user_id: _uuid.UUID, new_password_hash: str
) -> bool:
    res = await db.execute(
        update(m.User)
        .where(m.User.id == user_id)
        .values(password_hash=new_password_hash)
    )
    return res.rowcount > 0


async def update_user_active(
    db: AsyncSession, user_id: _uuid.UUID, is_active: bool
) -> bool:
    res = await db.execute(
        update(m.User)
        .where(m.User.id == user_id)
        .values(is_active=is_active)
    )
    return res.rowcount > 0


# ── API key admin ─────────────────────────────────────────────────────
async def list_api_keys_admin(
    db: AsyncSession,
    skip: int = 0,
    limit: int = 50,
    search: Optional[str] = None,
    user_id: Optional[_uuid.UUID] = None,
) -> Tuple[List[dict], int]:
    """List API keys semua user dengan JOIN ke users_arsip.

    Beda dengan ``dokumen.crud.list_api_keys`` (yang filter by user) —
    versi ini admin-scope. ``search`` mencocokkan email/nama user.
    """
    params: dict = {"lim": limit, "off": skip}
    where_parts = ["1=1"]
    if user_id is not None:
        where_parts.append("k.id_user = :uid")
        params["uid"] = user_id
    if search:
        where_parts.append("(LOWER(u.email) LIKE :like OR LOWER(u.nama) LIKE :like)")
        params["like"] = f"%{search.lower()}%"

    where_sql = " AND ".join(where_parts)

    list_sql = text(
        f"""
        SELECT
            k.id_api_key, k.id_user, k.api_key, k.created_at,
            k.is_active, k.last_used_at,
            u.email  AS user_email,
            u.nama   AS user_nama
        FROM api_keys k
        JOIN users_arsip u ON u.id = k.id_user
        WHERE {where_sql}
        ORDER BY k.created_at DESC
        LIMIT :lim OFFSET :off
        """
    )
    rows = (await db.execute(list_sql, params)).fetchall()

    count_sql = text(
        f"""
        SELECT COUNT(*)
        FROM api_keys k
        JOIN users_arsip u ON u.id = k.id_user
        WHERE {where_sql}
        """
    )
    total = (await db.execute(count_sql, params)).scalar_one()

    items = [
        {
            "id_api_key": int(r.id_api_key),
            "id_user": str(r.id_user),
            "user_email": r.user_email,
            "user_nama": r.user_nama,
            "is_active": r.is_active,
            "created_at": r.created_at,
            "last_used_at": r.last_used_at,
        }
        for r in rows
    ]
    return items, int(total)


async def deactivate_api_key_admin(
    db: AsyncSession, key_id: int
) -> bool:
    """Deactivate API key tanpa filter user (admin override)."""
    res = await db.execute(
        update(m.ApiKey)
        .where(m.ApiKey.id_api_key == key_id)
        .values(is_active=False)
    )
    return res.rowcount > 0


# ── Storage monitor (JOIN-only, no schema change) ──────────────────────
async def storage_overview(db: AsyncSession) -> dict:
    """Agregat total storage sistem via subqueries terpisah (1 baris hasil).

    Penting: pakai subquery bukan JOIN langsung. ``FROM users_arsip LEFT
    JOIN dokumen`` tanpa ``GROUP BY u.id`` akan menghasilkan 1 baris per
    (user, dokumen) — dan ``SUM(u.kuota_penyimpanan_byte)`` akan
    dikalikan jumlah dokumen per user. Contoh: 5 user × 15 GB + 9
    dokumen = 14 baris × 15 GB = 210 GB (salah), seharusnya 5 × 15 = 75 GB.

    Subquery aggregate terpisah menjamin satu baris hasil pasti untuk
    setiap metrik, tidak peduli ada dokumen atau tidak.
    """
    sql = text(
        """
        SELECT
            (SELECT COUNT(*) FROM users_arsip)                                       AS user_count,
            (SELECT COALESCE(SUM(kuota_penyimpanan_byte), 0)
                FROM users_arsip)                                                   AS total_quota,
            (SELECT COALESCE(SUM(penyimpanan_terpakai_byte), 0)
                FROM users_arsip)                                                   AS total_used_reported,
            (SELECT COUNT(*) FROM dokumen WHERE is_deleted = false)                 AS total_docs,
            (SELECT COUNT(*) FROM dokumen WHERE is_deleted = true)                  AS total_dihapus,
            (SELECT COALESCE(SUM(ukuran_byte), 0)
                FROM dokumen WHERE is_deleted = false)                              AS total_used_live
        """
    )
    row = (await db.execute(sql)).first()
    return {
        "user_count": int(row.user_count),
        "total_used_reported": int(row.total_used_reported),
        "total_used_live": int(row.total_used_live),
        "total_quota": int(row.total_quota),
        "total_docs": int(row.total_docs),
        "total_dihapus": int(row.total_dihapus),
    }


async def user_storage_breakdown(
    db: AsyncSession, limit: int = 100
) -> List[dict]:
    """Per-user storage summary dengan JOIN ke dokumen + api_keys.

    Ordered by ``penyimpanan_terpakai_byte`` DESC agar admin langsung
    lihat user dengan usage tertinggi di atas.
    """
    sql = text(
        """
        SELECT
            u.id, u.nama, u.email, u.is_active,
            u.penyimpanan_terpakai_byte                AS used_reported,
            COALESCE(SUM(d.ukuran_byte)
                FILTER (WHERE d.is_deleted = false), 0) AS used_live,
            u.kuota_penyimpanan_byte                    AS quota,
            COUNT(d.id) FILTER (WHERE d.is_deleted = false) AS doc_count,
            COALESCE(k_stats.api_key_count, 0)          AS api_key_count
        FROM users_arsip u
        LEFT JOIN dokumen d ON d.id_user = u.id
        LEFT JOIN (
            SELECT id_user, COUNT(*) AS api_key_count
            FROM api_keys GROUP BY id_user
        ) k_stats ON k_stats.id_user = u.id
        GROUP BY u.id, k_stats.api_key_count
        ORDER BY used_reported DESC
        LIMIT :lim
        """
    )
    rows = (await db.execute(sql, {"lim": limit})).fetchall()
    out: List[dict] = []
    for r in rows:
        reported = int(r.used_reported)
        quota = int(r.quota)
        pct = (reported / quota * 100.0) if quota > 0 else 0.0
        out.append(
            {
                "id": str(r.id),
                "nama": r.nama,
                "email": r.email,
                "is_active": r.is_active,
                "used_reported": reported,
                "used_live": int(r.used_live),
                "quota": quota,
                "pct": min(100.0, pct),
                "doc_count": int(r.doc_count),
                "api_key_count": int(r.api_key_count),
            }
        )
    return out


async def document_status_distribution(db: AsyncSession) -> List[dict]:
    """GROUP BY status untuk semua dokumen aktif."""
    sql = text(
        """
        SELECT status, COUNT(*) AS cnt
        FROM dokumen
        WHERE is_deleted = false
        GROUP BY status
        ORDER BY cnt DESC
        """
    )
    rows = (await db.execute(sql)).fetchall()
    return [{"status": r.status, "count": int(r.cnt)} for r in rows]
