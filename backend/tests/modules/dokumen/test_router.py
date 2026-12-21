import pytest_asyncio
import uuid
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.common.dependencies import CurrentUser, get_current_user, get_db, require_web_user
from app.core import status as status_mod
from app.core.archive_engine import ArchiveResult, ClassificationProfile, get_rejection_message
from app.core.config import settings
from app.core.minio import MinioUnavailable
from app.core.security import hash_password
from app.modules.dokumen import router as router_mod
from app.modules.dokumen.router import router

USER_ID = uuid.uuid4()
DOC_ID = uuid.uuid4()


def _fake_user(is_active=True, used=1000, quota=10_000_000, semester="5"):
    return SimpleNamespace(
        id=USER_ID,
        nama="Aulia Mahasiswa",
        email="aulia@kampus.ac.id",
        password_hash=hash_password("Password123!"),
        semester=semester,
        is_active=is_active,
        created_at=datetime.now(timezone.utc),
        kuota_penyimpanan_byte=quota,
        penyimpanan_terpakai_byte=used,
    )


def _fake_dokumen(doc_status="TERKLASIFIKASI", is_deleted=False, path_minio="users/1/krs.pdf"):
    label = SimpleNamespace(nama_label="KRS")
    pred_label = SimpleNamespace(nama_label="KRS")
    ocr_meta = SimpleNamespace(label_prediksi=pred_label, hasil_akurasi=0.92)
    tag_link = SimpleNamespace(tag=SimpleNamespace(nama_tag="Semester 5"))
    return SimpleNamespace(
        id=DOC_ID,
        id_user=USER_ID,
        id_label_final=1 if doc_status == "TERKLASIFIKASI" else None,
        nama_file_asli="krs.pdf",
        nama_file_sistem="2026_KRS_krs.pdf",
        path_minio=path_minio,
        tipe_file="application/pdf",
        ukuran_byte=5000,
        status=doc_status,
        sumber_upload="WEB",
        waktu_upload=datetime.now(timezone.utc),
        is_deleted=is_deleted,
        waktu_hapus=None,
        label=label if doc_status == "TERKLASIFIKASI" else None,
        ocr_metadata=ocr_meta,
        tag_links=[tag_link],
    )


@pytest.fixture
def mock_db():
    db = AsyncMock()
    db.commit = AsyncMock()
    return db


@pytest_asyncio.fixture
async def client(mock_db):
    app = FastAPI()
    app.include_router(router)

    fake_current = CurrentUser(user_id=str(USER_ID), email="aulia@kampus.ac.id", auth_method="jwt")
    app.dependency_overrides[get_db] = lambda: mock_db
    app.dependency_overrides[get_current_user] = lambda: fake_current
    app.dependency_overrides[require_web_user] = lambda: fake_current

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac


# ==========================================
# 1. Pengujian Autentikasi, OTP & Password
# ==========================================
@pytest.mark.asyncio
async def test_register_skenario(client, mocker):
    # Cabang 1: Email sudah terdaftar -> 409
    mocker.patch.object(router_mod.repo, "get_user_by_email", AsyncMock(return_value=_fake_user()))
    r_dup = await client.post(
        "/auth/register",
        json={"nama": "Aulia", "email": "aulia@kampus.ac.id", "password": "Password123!"},
    )
    assert r_dup.status_code == 409

    # Cabang 2: Sukses registrasi meskipun email SMTP gagal terkirim -> 201
    mocker.patch.object(router_mod.repo, "get_user_by_email", AsyncMock(return_value=None))
    mocker.patch.object(router_mod.repo, "create_user", AsyncMock(return_value=_fake_user(is_active=False)))
    mocker.patch.object(router_mod.repo, "ensure_default_labels", AsyncMock())
    mocker.patch.object(router_mod.repo, "create_email_verification", AsyncMock())
    mocker.patch.object(router_mod, "send_email_otp", AsyncMock(side_effect=RuntimeError("SMTP down")))

    r_ok = await client.post(
        "/auth/register",
        json={"nama": "Aulia", "email": "baru@kampus.ac.id", "password": "Password123!"},
    )
    assert r_ok.status_code == 201
    assert r_ok.json()["email"] == "aulia@kampus.ac.id"


@pytest.mark.asyncio
async def test_login_dan_refresh_skenario(client, mocker):
    # Login gagal (password salah) -> 401
    mocker.patch.object(router_mod.repo, "get_user_by_email", AsyncMock(return_value=_fake_user()))
    r_wrong = await client.post("/auth/login", json={"email": "aulia@kampus.ac.id", "password": "salah"})
    assert r_wrong.status_code == 401

    # Login gagal (akun belum aktif) -> 403
    mocker.patch.object(router_mod.repo, "get_user_by_email", AsyncMock(return_value=_fake_user(is_active=False)))
    r_inactive = await client.post("/auth/login", json={"email": "aulia@kampus.ac.id", "password": "Password123!"})
    assert r_inactive.status_code == 403

    # Login sukses -> 200
    mocker.patch.object(router_mod.repo, "get_user_by_email", AsyncMock(return_value=_fake_user(is_active=True)))
    r_ok = await client.post("/auth/login", json={"email": "aulia@kampus.ac.id", "password": "Password123!"})
    assert r_ok.status_code == 200
    refresh_token = r_ok.json()["refresh_token"]

    # Refresh token invalid (ValueError) -> 401
    patch_decode = mocker.patch.object(
        router_mod, "decode_refresh_token", side_effect=ValueError("Token bukan refresh token")
    )
    r_ref_bad = await client.post("/auth/refresh", json={"refresh_token": "token_palsu"})
    assert r_ref_bad.status_code == 401

    # Refresh token valid -> 200
    mocker.stop(patch_decode)
    mocker.patch.object(router_mod.repo, "get_user_by_id", AsyncMock(return_value=_fake_user()))
    r_ref_ok = await client.post("/auth/refresh", json={"refresh_token": refresh_token})
    assert r_ref_ok.status_code == 200


@pytest.mark.asyncio
async def test_activate_forgot_dan_reset_password(client, mocker):
    mocker.patch.object(router_mod.repo, "get_user_by_email", AsyncMock(return_value=None))
    assert (await client.post("/auth/activate", json={"email": "x@mail.com", "otp": "123456"})).status_code == 404

    mocker.patch.object(router_mod.repo, "get_user_by_email", AsyncMock(return_value=_fake_user(is_active=True)))
    assert (await client.post("/auth/activate", json={"email": "aulia@kampus.ac.id", "otp": "123456"})).status_code == 200

    mocker.patch.object(router_mod.repo, "get_user_by_email", AsyncMock(return_value=_fake_user(is_active=False)))
    mocker.patch.object(router_mod.repo, "verify_otp", AsyncMock(return_value=False))
    assert (await client.post("/auth/activate", json={"email": "aulia@kampus.ac.id", "otp": "000000"})).status_code == 400

    mocker.patch.object(router_mod.repo, "verify_otp", AsyncMock(return_value=True))
    mocker.patch.object(router_mod.repo, "activate_user", AsyncMock(return_value=True))
    assert (await client.post("/auth/activate", json={"email": "aulia@kampus.ac.id", "otp": "123456"})).status_code == 200

    mocker.patch.object(router_mod.repo, "create_email_verification", AsyncMock())
    mocker.patch.object(router_mod, "send_email_otp", AsyncMock())
    assert (await client.post("/auth/forgot-password", json={"email": "aulia@kampus.ac.id"})).status_code == 200

    mocker.patch.object(router_mod.repo, "update_user_password", AsyncMock(return_value=True))
    r_reset = await client.post(
        "/auth/reset-password",
        json={"email": "aulia@kampus.ac.id", "otp": "123456", "new_password": "NewPassword123!"},
    )
    assert r_reset.status_code == 200


# ==========================================
# 2. Pengujian Profil, Change Password & API Keys
# ==========================================
@pytest.mark.asyncio
async def test_profile_change_password_dan_api_keys(client, mocker):
    user = _fake_user()
    mocker.patch.object(router_mod.repo, "get_user_by_id", AsyncMock(return_value=user))
    assert (await client.get("/auth/me")).status_code == 200

    other_user = _fake_user()
    other_user.id = uuid.uuid4()
    mocker.patch.object(router_mod.repo, "get_user_by_email", AsyncMock(return_value=other_user))
    assert (await client.patch("/auth/me", json={"email": "dipakai@kampus.ac.id"})).status_code == 409

    assert (
        await client.post("/auth/change-password", json={"current_password": "salah", "new_password": "Baru12345!"})
    ).status_code == 401
    assert (
        await client.post("/auth/change-password", json={"current_password": "Password123!", "new_password": "Password123!"})
    ).status_code == 400

    mocker.patch.object(router_mod.repo, "update_user_password", AsyncMock(return_value=True))
    assert (
        await client.post("/auth/change-password", json={"current_password": "Password123!", "new_password": "Baru12345!"})
    ).status_code == 204

    fake_key = SimpleNamespace(id_api_key=1, created_at=datetime.now(timezone.utc), is_active=True, last_used_at=None)
    mocker.patch.object(router_mod.repo, "create_api_key", AsyncMock(return_value=fake_key))
    assert (await client.post("/auth/api-keys")).status_code == 200

    mocker.patch.object(router_mod.repo, "list_api_keys", AsyncMock(return_value=[fake_key]))
    assert len((await client.get("/auth/api-keys")).json()) == 1

    mocker.patch.object(router_mod.repo, "deactivate_api_key", AsyncMock(return_value=False))
    assert (await client.delete("/auth/api-keys/999")).status_code == 404

    mocker.patch.object(router_mod.repo, "deactivate_api_key", AsyncMock(return_value=True))
    assert (await client.delete("/auth/api-keys/1")).status_code == 204


# ==========================================
# 3. Pengujian Upload Web (Termasuk Validasi 415 & Pesan Penolakan)
# ==========================================
@pytest.mark.asyncio
async def test_upload_web_skenario(client, mocker, monkeypatch):
    monkeypatch.setattr(settings, "MAX_FILE_SIZE_BYTES", 1024 * 1024)
    monkeypatch.setattr(settings, "CLASSIFIER_CONFIDENCE_THRESHOLD", 0.75)
    # DB di test ini di-mock, jadi profil klasifikasi user tidak bisa dibaca
    # dari tabel sungguhan -> pakai profil default (mode model sistem).
    mocker.patch.object(
        router_mod, "load_profile", AsyncMock(return_value=ClassificationProfile())
    )

    # 1. Format file tidak didukung -> 415 Unsupported Media Type
    r_unsup = await client.post(
        "/dokumen/upload",
        files={
            "file": (
                "dokumen.docx",
                b"isi_docx",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
    )
    assert r_unsup.status_code == 415
    assert r_unsup.json()["detail"] == get_rejection_message("unsupported_type")

    # 2. File kosong -> 400 Bad Request
    r_empty = await client.post(
        "/dokumen/upload",
        files={"file": ("kosong.pdf", b"", "application/pdf")},
    )
    assert r_empty.status_code == 400
    assert r_empty.json()["detail"] == get_rejection_message("empty")

    # 3. File melebihi batas ukuran -> 413 Request Entity Too Large
    monkeypatch.setattr(settings, "MAX_FILE_SIZE_BYTES", 5)
    r_over = await client.post(
        "/dokumen/upload",
        files={"file": ("besar.pdf", b"123456", "application/pdf")},
    )
    assert r_over.status_code == 413
    monkeypatch.setattr(settings, "MAX_FILE_SIZE_BYTES", 1024 * 1024)

    # 4. Quota terlampaui -> 413
    mocker.patch.object(
        router_mod.repo,
        "get_user_by_id",
        AsyncMock(return_value=_fake_user(used=999_999, quota=1000)),
    )
    r_quota = await client.post(
        "/dokumen/upload",
        files={"file": ("krs.pdf", b"isi_pdf", "application/pdf")},
    )
    assert r_quota.status_code == 413
    assert get_rejection_message("quota_exceeded") in r_quota.json()["detail"]

    # 5. Ditolak AI (stored=False) -> 400
    mocker.patch.object(
        router_mod.repo, "get_user_by_id", AsyncMock(return_value=_fake_user())
    )
    mocker.patch.object(router_mod.repo, "ensure_default_labels", AsyncMock())
    rejected_res = ArchiveResult(
        stored=False,
        object_key=None,
        label="Lainnya",
        confidence=0.1,
        compressed_bytes=None,
        compressed_size=0,
        original_size=10,
        ocr_text="",
        content_type="application/pdf",
        file_name="struk.pdf",
        rejection_reason="not_academic",
    )
    mocker.patch.object(
        router_mod, "process_upload", AsyncMock(return_value=rejected_res)
    )
    r_rej = await client.post(
        "/dokumen/upload",
        files={"file": ("struk.pdf", b"isi_struk", "application/pdf")},
    )
    assert r_rej.status_code == 400
    assert r_rej.json()["detail"] == get_rejection_message("not_academic")

    # 6. MinIO unavailable -> 503
    low_conf_res = ArchiveResult(
        stored=True,
        object_key="users/1/krs.pdf",
        label="KRS",
        confidence=0.55,
        compressed_bytes=b"abc",
        compressed_size=3,
        original_size=10,
        ocr_text="KRS",
        content_type="application/pdf",
        file_name="krs.pdf",
    )
    mocker.patch.object(
        router_mod, "process_upload", AsyncMock(return_value=low_conf_res)
    )
    mocker.patch.object(
        router_mod,
        "upload_to_minio",
        AsyncMock(side_effect=MinioUnavailable("MinIO down")),
    )
    r_503 = await client.post(
        "/dokumen/upload",
        files={"file": ("krs.pdf", b"isi_krs", "application/pdf")},
    )
    assert r_503.status_code == 503
    assert r_503.json()["detail"] == get_rejection_message("storage_unavailable")

    # 7. Sukses upload di bawah threshold -> status PERLU_TINJAUAN (201)
    mocker.patch.object(
        router_mod, "upload_to_minio", AsyncMock(return_value="users/1/krs.pdf")
    )
    fake_doc = _fake_dokumen(doc_status=status_mod.PERLU_TINJAUAN)
    mocker.patch.object(
        router_mod.repo,
        "create_dokumen_with_metadata",
        AsyncMock(return_value=fake_doc),
    )
    mocker.patch.object(
        router_mod,
        "_dokumen_to_pydantic",
        AsyncMock(return_value=router_mod._to_dokumen_out(fake_doc)),
    )
    r_ok = await client.post(
        "/dokumen/upload",
        files={"file": ("krs.pdf", b"isi_krs", "application/pdf")},
        data={"tags": "Ganjil, 2026"},
    )
    assert r_ok.status_code == 201
    assert r_ok.json()["status"] == status_mod.PERLU_TINJAUAN

@pytest.mark.asyncio
async def test_upload_extension_silent_ignore_dan_sukses(client, mocker, monkeypatch):
    monkeypatch.setattr(settings, "MAX_FILE_SIZE_BYTES", 1024 * 1024)
    monkeypatch.setattr(settings, "CLASSIFIER_CONFIDENCE_THRESHOLD", 0.75)
    mocker.patch.object(
        router_mod, "load_profile", AsyncMock(return_value=ClassificationProfile())
    )

    # 1. Stage 0: Format tidak didukung -> HTTP 200 dengan accepted=False
    r_unsup = await client.post(
        "/dokumen/extension-upload",
        files={"file": ("script.exe", b"MZ...", "application/x-msdownload")},
    )
    assert r_unsup.status_code == 200
    assert r_unsup.json()["accepted"] is False
    assert r_unsup.json()["reason"] == get_rejection_message("unsupported_type")

    # 2. Stage 1a: File kosong -> HTTP 200 dengan reason="empty"
    r_empty = await client.post(
        "/dokumen/extension-upload",
        files={"file": ("empty.pdf", b"", "application/pdf")},
    )
    assert r_empty.status_code == 200
    assert r_empty.json()["accepted"] is False
    assert r_empty.json()["reason"] == get_rejection_message("empty")

    # 3. Stage 1b: Oversize -> HTTP 200 dengan reason="oversize"
    monkeypatch.setattr(settings, "MAX_FILE_SIZE_BYTES", 3)
    r_over = await client.post(
        "/dokumen/extension-upload",
        files={"file": ("big.pdf", b"1234", "application/pdf")},
    )
    assert r_over.status_code == 200
    assert r_over.json()["accepted"] is False
    assert r_over.json()["reason"] == get_rejection_message("oversize")
    monkeypatch.setattr(settings, "MAX_FILE_SIZE_BYTES", 1024 * 1024)

    # 4. Stage 4: MinIO mati -> HTTP 200 dengan reason="storage_unavailable"
    mocker.patch.object(
        router_mod.repo, "get_user_by_id", AsyncMock(return_value=_fake_user())
    )
    mocker.patch.object(router_mod.repo, "ensure_default_labels", AsyncMock())
    valid_res = ArchiveResult(
        stored=True,
        object_key="users/1/krs.pdf",
        label="KRS",
        confidence=0.95,
        compressed_bytes=b"abc",
        compressed_size=3,
        original_size=10,
        ocr_text="KRS",
        content_type="application/pdf",
        file_name="krs.pdf",
    )
    mocker.patch.object(
        router_mod, "process_upload", AsyncMock(return_value=valid_res)
    )
    mocker.patch.object(
        router_mod,
        "upload_to_minio",
        AsyncMock(side_effect=MinioUnavailable("MinIO down")),
    )
    r_minio = await client.post(
        "/dokumen/extension-upload",
        files={"file": ("krs.pdf", b"isi", "application/pdf")},
    )
    assert r_minio.status_code == 200
    assert r_minio.json()["accepted"] is False
    assert r_minio.json()["reason"] == get_rejection_message("storage_unavailable")

    # 5. Stage 5: Sukses penuh -> accepted=True
    mocker.patch.object(
        router_mod, "upload_to_minio", AsyncMock(return_value="users/1/krs.pdf")
    )
    fake_doc = _fake_dokumen(doc_status=status_mod.TERKLASIFIKASI)
    mocker.patch.object(
        router_mod.repo,
        "create_dokumen_with_metadata",
        AsyncMock(return_value=fake_doc),
    )
    mocker.patch.object(
        router_mod,
        "_dokumen_to_pydantic",
        AsyncMock(return_value=router_mod._to_dokumen_out(fake_doc)),
    )
    r_ok = await client.post(
        "/dokumen/extension-upload",
        files={"file": ("krs.pdf", b"isi", "application/pdf")},
    )
    assert r_ok.status_code == 200
    assert r_ok.json()["accepted"] is True


@pytest.mark.asyncio
async def test_crud_konfirmasi_download_dan_delete(client, mocker):
    doc_review = _fake_dokumen(doc_status=status_mod.PERLU_TINJAUAN)
    doc_done = _fake_dokumen(doc_status=status_mod.TERKLASIFIKASI)

    mocker.patch.object(
        router_mod.repo, "list_dokumen", AsyncMock(return_value=([doc_done], 1))
    )
    assert (await client.get("/dokumen")).status_code == 200

    mocker.patch.object(
        router_mod.repo, "list_review_queue", AsyncMock(return_value=[doc_review])
    )
    assert (await client.get("/dokumen/perlu-tinjauan")).status_code == 200

    assert (
        await client.patch(f"/dokumen/{DOC_ID}/konfirmasi-label", json={})
    ).status_code == 400

    mocker.patch.object(
        router_mod.repo, "get_dokumen", AsyncMock(return_value=doc_done)
    )
    assert (
        await client.patch(
            f"/dokumen/{DOC_ID}/konfirmasi-label", json={"id_label_final": 1}
        )
    ).status_code == 409

    mocker.patch.object(
        router_mod.repo, "get_dokumen", AsyncMock(return_value=doc_review)
    )
    mocker.patch.object(
        router_mod.repo, "set_dokumen_status", AsyncMock(return_value=doc_done)
    )
    mocker.patch.object(
        router_mod,
        "_dokumen_to_pydantic",
        AsyncMock(return_value=router_mod._to_dokumen_out(doc_done)),
    )
    assert (
        await client.patch(
            f"/dokumen/{DOC_ID}/konfirmasi-label", json={"id_label_final": 1}
        )
    ).status_code == 200

    mocker.patch.object(
        router_mod.repo, "get_dokumen", AsyncMock(return_value=doc_done)
    )
    mocker.patch.object(
        router_mod, "presigned_get_url", AsyncMock(return_value="http://minio/url")
    )
    assert (await client.get(f"/dokumen/{DOC_ID}/download-url")).json()[
        "url"
    ] == "http://minio/url"

    async def _fake_stream(*_args):
        yield b"chunk_data"

    mocker.patch.object(router_mod, "stream_object", side_effect=_fake_stream)
    r_raw = await client.get(f"/dokumen/{DOC_ID}/raw")
    assert r_raw.status_code == 200
    assert r_raw.content == b"chunk_data"

    # Hard delete: dokumen tidak ditemukan (404), MinIO offline (503), dan sukses (204)
    mocker.patch.object(router_mod.repo, "hard_delete_dokumen", AsyncMock(return_value=False))
    assert (await client.delete(f"/dokumen/{DOC_ID}")).status_code == 404

    mocker.patch.object(router_mod.repo, "hard_delete_dokumen", AsyncMock(side_effect=MinioUnavailable("MinIO offline")))
    assert (await client.delete(f"/dokumen/{DOC_ID}")).status_code == 503

    mocker.patch.object(router_mod.repo, "hard_delete_dokumen", AsyncMock(return_value=True))
    assert (await client.delete(f"/dokumen/{DOC_ID}")).status_code == 204


@pytest.mark.asyncio
async def test_search_dan_dashboard(client, mocker):
    doc = _fake_dokumen()

    mocker.patch.object(
        router_mod.repo, "search_by_name", AsyncMock(return_value=[doc])
    )
    assert len((await client.get("/dokumen/search/by-name?q=krs")).json()) == 1

    mocker.patch.object(
        router_mod.repo, "search_by_label_and_tag", AsyncMock(return_value=[doc])
    )
    assert (
        len((await client.get("/dokumen/search/by-metadata?label_id=1")).json()) == 1
    )

    mocker.patch.object(
        router_mod.repo,
        "search_fulltext",
        AsyncMock(return_value=[(doc, "potongan krs")]),
    )
    r_fts = await client.get("/dokumen/search/fulltext?q=krs")
    assert r_fts.status_code == 200
    assert r_fts.json()[0]["snippet"] == "potongan krs"

    mocker.patch.object(
        router_mod.repo,
        "category_stats",
        AsyncMock(return_value=[("KRS", 3, 15000)]),
    )
    assert (await client.get("/dashboard/categories")).json()[0]["count"] == 3

    mocker.patch.object(
        router_mod.repo, "storage_stats", AsyncMock(return_value=(500, 1000, 2))
    )
    assert (await client.get("/dashboard/storage")).json()["used_pct"] == 50.0

    mocker.patch.object(
        router_mod.repo, "storage_stats", AsyncMock(return_value=(0, 0, 0))
    )
    assert (await client.get("/dashboard/storage")).json()["used_pct"] == 0.0
