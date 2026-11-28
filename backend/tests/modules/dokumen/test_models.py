import uuid
from datetime import datetime, timezone

from sqlalchemy import UniqueConstraint

from app.core.database import Base
from app.modules.dokumen.models import (
    ApiKey,
    Dokumen,
    DokumenTag,
    EmailVerification,
    Label,
    MetadataOcrAi,
    Tag,
    User,
)


# ==========================================
# 1. Verifikasi Registrasi Tabel di Metadata
# ==========================================
def test_semua_tabel_terdaftar_di_metadata():
    expected_tables = {
        "users_arsip",
        "api_keys",
        "labels",
        "tags",
        "dokumen",
        "metadata_ocr_ai",
        "dokumen_tags",
        "email_verifications",
    }
    assert expected_tables.issubset(set(Base.metadata.tables.keys()))


# ==========================================
# 2. Verifikasi Inisialisasi & Nilai Default Kolom
# ==========================================
def test_user_model_dan_default():
    user = User(
        nama="Aulia",
        email="aulia@kampus.ac.id",
        password_hash="hashed_secret",
    )
    assert user.nama == "Aulia"
    assert user.semester is None

    # Cek konfigurasi default kolom di tabel
    cols = User.__table__.columns
    assert cols["penyimpanan_terpakai_byte"].default.arg == 0
    assert cols["kuota_penyimpanan_byte"].default.arg == 15 * 1024 * 1024 * 1024
    assert cols["is_active"].default.arg is True


def test_dokumen_model_dan_default():
    uid = uuid.uuid4()
    dok = Dokumen(
        id_user=uid,
        nama_file_asli="KRS_Ganjil.pdf",
        nama_file_sistem="uuid_KRS_Ganjil.pdf",
        path_minio="users/1/dokumen/uuid_KRS_Ganjil.pdf",
        tipe_file="application/pdf",
        ukuran_byte=102400,
        sumber_upload="WEB",
    )
    assert dok.id_label_final is None
    assert dok.waktu_hapus is None

    cols = Dokumen.__table__.columns
    assert cols["status"].default.arg == "TERKLASIFIKASI"
    assert cols["is_deleted"].default.arg is False


def test_email_verification_model_dan_default():
    now = datetime.now(timezone.utc)
    verif = EmailVerification(
        email="user@kampus.ac.id",
        otp_hash="sha256_otp",
        expires_at=now,
    )
    assert verif.email == "user@kampus.ac.id"

    cols = EmailVerification.__table__.columns
    assert cols["is_used"].default.arg is False
    assert cols["attempts"].default.arg == 0


# ==========================================
# 3. Verifikasi Relasi Antar-Model (ORM)
# ==========================================
def test_relasi_orm_user_dokumen_ocr_dan_tag():
    user = User(nama="Budi", email="budi@mail.com", password_hash="hash")
    api_key = ApiKey(api_key="apk_hash_123", user=user)
    label = Label(id_label=1, nama_label="KRS")
    tag = Tag(nama_tag="Semester 5", user=user)

    dok = Dokumen(
        user=user,
        label=label,
        nama_file_asli="krs.pdf",
        nama_file_sistem="sys_krs.pdf",
        path_minio="users/budi/krs.pdf",
        tipe_file="application/pdf",
        ukuran_byte=50000,
        sumber_upload="EXTENSION",
    )

    ocr_meta = MetadataOcrAi(
        dokumen=dok,
        id_label_prediksi=1,
        label_prediksi=label,
        teks_ocr_raw="Kartu Rencana Studi",
        hasil_akurasi=0.96,
    )

    dok_tag = DokumenTag(dokumen=dok, tag=tag)

    # Verifikasi bidirectional relationship
    assert api_key in user.api_keys
    assert tag in user.tags
    assert dok in user.dokumen
    assert dok.ocr_metadata is ocr_meta
    assert dok_tag in dok.tag_links
    assert dok.label.nama_label == "KRS"


# ==========================================
# 4. Verifikasi Unique Constraint & Composite Index
# ==========================================
def test_constraints_dan_indexes():
    # Cek UniqueConstraint pada Tag (id_user, nama_tag)
    tag_constraints = [
        c.name for c in Tag.__table__.constraints if isinstance(c, UniqueConstraint)
    ]
    assert "uq_tags_user_nama" in tag_constraints

    # Cek Composite Index pada Dokumen
    dok_indexes = {idx.name for idx in Dokumen.__table__.indexes}
    assert "ix_dokumen_user_deleted_upload" in dok_indexes

    # Cek Composite Index pada EmailVerification
    verif_indexes = {idx.name for idx in EmailVerification.__table__.indexes}
    assert "ix_email_verif_email_unused" in verif_indexes
