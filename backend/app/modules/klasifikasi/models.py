"""Model ORM untuk klasifikasi kustom per-user.

Tiga tabel:
- ``user_classification_settings`` — preferensi mode klasifikasi milik user
                                    (model sistem vs keyword OCR) + ambang
                                    persentase minimum.
- ``user_custom_categories``     — kategori tambahan milik user beserta
                                    daftar keyword-nya (dipakai user saat
                                    mode keyword aktif).
- ``dokumen_klasifikasi_rincian`` — jejak hasil penilaian keyword per dokumen
                                    (kategori mana, keyword mana yang cocok,
                                    persentase-nya), supaya user bisa melihat
                                    alasan dokumen diklasifikasikan seperti itu.

Tabel di atas berdiri sendiri; tabel lama (``labels``, ``dokumen``,
``metadata_ocr_ai``) tidak diubah strukturnya.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
# Impor model Users & Dokumen supaya target foreign key (users_arsip, dokumen)
# selalu terdaftar di metadata — tanpa ini flush gagal kalau modul ini
# diimpor duluan sebelum app.modules.dokumen.models.
from app.modules.dokumen import models as _dokumen_models  # noqa: F401


#: Mode klasifikasi yang bisa dipilih user.
#:
#: ``MODEL``  — pakai base model sistem (IndoBERT + guard keyword bawaan).
#:               Perilaku ini sama persis dengan sebelum fitur ini ada.
#: ``KEYWORD``— klasifikasi dihitung dari hasil OCR: setiap kategori dinilai
#:               dari persentase keyword-nya yang ditemukan. Cocok untuk user
#:               yang ingin mengatur sendiri kategori dan kata kuncinya.
MODE_MODEL = "MODEL"
MODE_KEYWORD = "KEYWORD"

VALID_MODES = (MODE_MODEL, MODE_KEYWORD)

#: Ambang persentase default: minimal 40% keyword kategori harus ditemukan
#: supaya kategori itu dianggap cocok (dan dokumen dianggap valid).
DEFAULT_MIN_KEYWORD_PERCENT = 40.0


class UserClassificationSettings(Base):
    """Preferensi klasifikasi milik satu user.

    Satu baris per user (``id_user`` = primary key). Kalau baris belum ada,
    dipakai nilai default: mode model sistem.
    """

    __tablename__ = "user_classification_settings"

    id_user: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users_arsip.id", ondelete="CASCADE"),
        primary_key=True,
    )
    mode: Mapped[str] = mapped_column(
        String(20), default=MODE_MODEL, nullable=False
    )
    min_keyword_percent: Mapped[float] = mapped_column(
        Float, default=DEFAULT_MIN_KEYWORD_PERCENT, nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class UserCustomCategory(Base):
    """Kategori klasifikasi tambahan milik satu user.

    ``nama`` sengaja TIDAK unik global — dua user boleh punya kategori
    bernama sama (mis. "Kartu Keluarga") dengan keyword berbeda. Yang unik
    adalah kombinasi ``(id_user, nama)``.

    Kalau ``nama`` sama dengan salah satu kategori sistem (KRS / KHS /
    Transkrip / Sertifikat), kategori user ini **menggantikan** keyword
    sistem kategori tersebut.
    """

    __tablename__ = "user_custom_categories"

    __table_args__ = (
        UniqueConstraint("id_user", "nama", name="uq_user_custom_category_nama"),
        Index("ix_user_custom_categories_user", "id_user"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    id_user: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users_arsip.id", ondelete="CASCADE"),
        nullable=False,
    )
    nama: Mapped[str] = mapped_column(String(100), nullable=False)
    keywords: Mapped[list] = mapped_column(
        JSON, nullable=False, default=list
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class DokumenKlasifikasiRincian(Base):
    """Jejak penilaian keyword untuk satu dokumen.

    Disimpan saat mode keyword aktif, supaya user bisa melihat di detail
    dokumen: kategori mana yang menang, keyword mana yang cocok, dan
    persentase kecocokannya.
    """

    __tablename__ = "dokumen_klasifikasi_rincian"

    __table_args__ = (
        Index("ix_dokumen_klasifikasi_rincian_dokumen", "id_dokumen"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    id_dokumen: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("dokumen.id", ondelete="CASCADE"),
        nullable=False,
    )
    id_user: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users_arsip.id", ondelete="CASCADE"),
        nullable=False,
    )
    mode: Mapped[str] = mapped_column(String(20), nullable=False)
    kategori_terpilih: Mapped[Optional[str]] = mapped_column(
        String(100), nullable=True
    )
    persen_kecocokan: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    keyword_cocok: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    #: Ringkasan per kategori: [{"nama": ..., "persen": ..., "keyword_cocok": [...]}]
    rincian_kategori: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
