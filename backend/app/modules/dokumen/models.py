"""ORM models untuk tabel inti PRD Arsip Pintar.

Skema persis seperti PRD bagian 5. Field PRD:
- Users: id (UUID), nama, email (unique), password_hash,
  penyimpanan_terpakai_byte, kuota_penyimpanan_byte
- Api_Keys: id_api_key (Int autoinc), id_user (FK), api_key (hash, unique),
  created_at, is_active
- Labels: id_label (Int), nama_label (String)
- Tags: id_tag (Int autoinc), nama_tag, id_user (FK)
- Dokumen: id (UUID), id_user, id_label_final, nama_file_asli,
  nama_file_sistem, path_minio, tipe_file, ukuran_byte, status,
  sumber_upload (WEB | EXTENSION), waktu_upload, is_deleted, waktu_hapus
- Metadata_OCR_AI: id_dokumen (PK FK), id_label_prediksi, teks_ocr_raw,
  teks_tsvector (TSVector), hasil_akurasi, is_manually_labeled
- Dokumen_Tags: id_dokumen + id_tag (composite PK)
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import List, Optional

from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


# ── 1. Users ──────────────────────────────────────────────────────────────
class User(Base):
    __tablename__ = "users_arsip"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    nama: Mapped[str] = mapped_column(String(150), nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    penyimpanan_terpakai_byte: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    kuota_penyimpanan_byte: Mapped[int] = mapped_column(BigInteger, default=15 * 1024 * 1024 * 1024, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    semester: Mapped[Optional[str]]= mapped_column(String(10), nullable=True)

    api_keys: Mapped[List["ApiKey"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    tags: Mapped[List["Tag"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    dokumen: Mapped[List["Dokumen"]] = relationship(back_populates="user", cascade="all, delete-orphan")


# ── 2. Api_Keys ───────────────────────────────────────────────────────────
class ApiKey(Base):
    __tablename__ = "api_keys"

    id_api_key: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    id_user: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users_arsip.id", ondelete="CASCADE"), nullable=False, index=True)
    api_key: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    last_used_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    user: Mapped[User] = relationship(back_populates="api_keys")


# ── 3. Labels ─────────────────────────────────────────────────────────────
class Label(Base):
    __tablename__ = "labels"

    id_label: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    nama_label: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)


# ── 4. Tags ───────────────────────────────────────────────────────────────
class Tag(Base):
    __tablename__ = "tags"

    id_tag: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    nama_tag: Mapped[str] = mapped_column(String(60), nullable=False)
    id_user: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users_arsip.id", ondelete="CASCADE"), nullable=False, index=True)

    user: Mapped[User] = relationship(back_populates="tags")

    __table_args__ = (
        UniqueConstraint("id_user", "nama_tag", name="uq_tags_user_nama"),
    )


# ── 5. Dokumen ────────────────────────────────────────────────────────────
class Dokumen(Base):
    __tablename__ = "dokumen"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    id_user: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users_arsip.id", ondelete="CASCADE"), nullable=False, index=True)
    # Nullable: dokumen PERLU_TINJAUAN menunggu user memilih label.
    id_label_final: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("labels.id_label"), nullable=True, index=True)
    nama_file_asli: Mapped[str] = mapped_column(String(255), nullable=False)
    nama_file_sistem: Mapped[str] = mapped_column(String(255), nullable=False)
    path_minio: Mapped[str] = mapped_column(String(500), nullable=False)
    tipe_file: Mapped[str] = mapped_column(String(100), nullable=False)
    ukuran_byte: Mapped[int] = mapped_column(BigInteger, nullable=False)
    # Pipeline: MENUNGGU → DIPROSES → TERKLASIFIKASI | PERLU_TINJAUAN.
    # Lihat app.core.status.
    status: Mapped[str] = mapped_column(String(30), default="TERKLASIFIKASI", nullable=False)
    sumber_upload: Mapped[str] = mapped_column(String(20), nullable=False)  # WEB | EXTENSION
    waktu_upload: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False, index=True)
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)
    waktu_hapus: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    user: Mapped[User] = relationship(back_populates="dokumen")
    label: Mapped[Label] = relationship()
    ocr_metadata: Mapped[Optional["MetadataOcrAi"]] = relationship(back_populates="dokumen", uselist=False, cascade="all, delete-orphan")
    tag_links: Mapped[List["DokumenTag"]] = relationship(back_populates="dokumen", cascade="all, delete-orphan")


# ── 6. Metadata_OCR_AI ────────────────────────────────────────────────────
# teks_tsvector di-handle via raw SQL di migration (TSVector belum
# disupport native di ORM SQLAlchemy 2.0 untuk declarative). Di sini
# kita siapkan kolomnya sebagai String kosong dulu; trigger / view
# Postgres nanti yang handle FTS index-nya.
class MetadataOcrAi(Base):
    __tablename__ = "metadata_ocr_ai"

    id_dokumen: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("dokumen.id", ondelete="CASCADE"),
        primary_key=True,
    )
    id_label_prediksi: Mapped[int] = mapped_column(Integer, ForeignKey("labels.id_label"), nullable=False)
    teks_ocr_raw: Mapped[str] = mapped_column(Text, nullable=False)
    hasil_akurasi: Mapped[float] = mapped_column(Float, nullable=False)
    is_manually_labeled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    dokumen: Mapped[Dokumen] = relationship(back_populates="ocr_metadata")
    label_prediksi: Mapped[Label] = relationship(foreign_keys=[id_label_prediksi])


# ── 7. Dokumen_Tags ───────────────────────────────────────────────────────
class DokumenTag(Base):
    __tablename__ = "dokumen_tags"

    id_dokumen: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("dokumen.id", ondelete="CASCADE"),
        primary_key=True,
    )
    id_tag: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("tags.id_tag", ondelete="CASCADE"),
        primary_key=True,
    )

    dokumen: Mapped[Dokumen] = relationship(back_populates="tag_links")
    tag: Mapped[Tag] = relationship()


# Index gabungan yang sering dipakai di dashboard & list dokumen.
Index("ix_dokumen_user_deleted_upload", Dokumen.id_user, Dokumen.is_deleted, Dokumen.waktu_upload.desc())

# ── 8. Email_Verifications ────────────────────────────────────────────────
class EmailVerification(Base):
    __tablename__ = "email_verifications"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(String(255), index=True, nullable=False)
    otp_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    is_used: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


# Index pencarian cepat untuk query verifikasi: mencari email aktif yang belum dipakai
Index("ix_email_verif_email_unused", EmailVerification.email, EmailVerification.is_used)
