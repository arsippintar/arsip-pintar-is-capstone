from unittest.mock import patch, AsyncMock, MagicMock
import uuid

# --- 1. Test Web Upload (Sukses) ---
@patch("app.modules.dokumen.router.repo.get_user_by_id", new_callable=AsyncMock)
@patch("app.modules.dokumen.router.process_upload", new_callable=AsyncMock)
@patch("app.modules.dokumen.router.upload_to_minio", new_callable=AsyncMock)
@patch("app.modules.dokumen.router.repo.create_dokumen_with_metadata", new_callable=AsyncMock)
@patch("app.modules.dokumen.router._dokumen_to_pydantic", new_callable=AsyncMock)
def test_upload_web_success(
    mock_to_pydantic, mock_create_doc, mock_minio, mock_process, mock_get_user, client
):
    # 1. Mock Data User (Kuota Aman)
    mock_user = AsyncMock()
    mock_user.penyimpanan_terpakai_byte = 1000
    mock_user.kuota_penyimpanan_byte = 15000000
    mock_user.semester = "7"
    mock_get_user.return_value = mock_user

    # 2. Mock Hasil AI / OCR
    mock_ai_result = MagicMock()
    mock_ai_result.stored = True
    mock_ai_result.confidence = 0.95  # Di atas threshold -> TERKLASIFIKASI
    mock_ai_result.label = "KRS"
    mock_ai_result.object_key = "test-path/file.pdf"
    mock_ai_result.compressed_size = 500
    mock_ai_result.original_size = 1000
    mock_ai_result.ocr_text = "Teks OCR"
    mock_ai_result.content_type = "application/pdf"
    mock_process.return_value = mock_ai_result

    # 3. Mock Data Kembalian Dokumen
    mock_doc = MagicMock()
    mock_doc.id = uuid.uuid4()
    mock_create_doc.return_value = mock_doc

    mock_to_pydantic.return_value = {
        "id": str(mock_doc.id),
        "id_user": str(uuid.uuid4()),
        "nama_file_asli": "test.pdf",
        "nama_file_sistem": "2026_11_SMT-7_KRS.pdf",
        "path_minio": "test-path/file.pdf",
        "tipe_file": "application/pdf",
        "ukuran_byte": 500,
        "status": "TERKLASIFIKASI",
        "sumber_upload": "WEB",
        "waktu_upload": "2026-11-08T00:00:00Z",
        "is_deleted": False,
        "tags": []
    }

    # Eksekusi Endpoint menggunakan file dummy
    response = client.post(
        "/api/dokumen/upload",
        files={"file": ("test.pdf", b"dummy content", "application/pdf")},
        data={"tags": "Tugas,Penting"}
    )

    assert response.status_code == 201
    assert response.json()["status"] == "TERKLASIFIKASI"
    assert response.json()["label"] == "KRS"
    assert "dokumen" in response.json()

# --- 2. Test Web Upload (Kuota Habis) ---
@patch("app.modules.dokumen.router.repo.get_user_by_id", new_callable=AsyncMock)
def test_upload_web_quota_exceeded(mock_get_user, client):
    # Mock Data User (Kuota Habis)
    mock_user = AsyncMock()
    mock_user.penyimpanan_terpakai_byte = 15000000
    mock_user.kuota_penyimpanan_byte = 15000000  # Tidak ada sisa
    mock_get_user.return_value = mock_user

    response = client.post(
        "/api/dokumen/upload",
        files={"file": ("test.pdf", b"dummy content", "application/pdf")}
    )

    assert response.status_code == 413
    assert "Quota terlampaui" in response.json()["detail"]

# --- 3. Test Upload Extension (Sukses) ---
@patch("app.modules.dokumen.router.repo.get_user_by_id", new_callable=AsyncMock)
@patch("app.modules.dokumen.router.process_upload", new_callable=AsyncMock)
@patch("app.modules.dokumen.router.upload_to_minio", new_callable=AsyncMock)
@patch("app.modules.dokumen.router.repo.create_dokumen_with_metadata", new_callable=AsyncMock)
@patch("app.modules.dokumen.router._dokumen_to_pydantic", new_callable=AsyncMock)
def test_upload_extension_success(
    mock_to_pydantic, mock_create_doc, mock_minio, mock_process, mock_get_user, client
):
    mock_user = AsyncMock()
    mock_user.penyimpanan_terpakai_byte = 1000
    mock_user.kuota_penyimpanan_byte = 15000000
    mock_user.semester = "7"
    mock_get_user.return_value = mock_user

    # Mock AI hasil confidence rendah (PERLU_TINJAUAN)
    mock_ai_result = MagicMock()
    mock_ai_result.stored = True
    mock_ai_result.confidence = 0.40  # Di bawah threshold
    mock_ai_result.label = "KHS"
    mock_ai_result.object_key = "test-path/ext.pdf"
    mock_ai_result.compressed_size = 500
    mock_ai_result.original_size = 1000
    mock_ai_result.ocr_text = "Teks OCR buram"
    mock_ai_result.content_type = "application/pdf"
    mock_process.return_value = mock_ai_result

    mock_doc = MagicMock()
    mock_doc.id = uuid.uuid4()
    mock_create_doc.return_value = mock_doc

    mock_to_pydantic.return_value = {
        "id": str(mock_doc.id),
        "id_user": str(uuid.uuid4()),
        "nama_file_asli": "ext.pdf",
        "nama_file_sistem": "2026_11_SMT-7_KHS.pdf",
        "path_minio": "test-path/ext.pdf",
        "tipe_file": "application/pdf",
        "ukuran_byte": 500,
        "status": "PERLU_TINJAUAN",
        "sumber_upload": "EXTENSION",
        "waktu_upload": "2026-11-08T00:00:00Z",
        "is_deleted": False,
        "tags": []
    }

    # Endpoint ekstensi tidak menggunakan token JWT, melainkan API Key
    # (di-handle otomatis secara mock oleh conftest `mock_user`)
    response = client.post(
        "/api/dokumen/extension-upload",
        files={"file": ("ext.pdf", b"dummy extension content", "application/pdf")}
    )

    # Ekstensi selalu me-return 200 OK
    assert response.status_code == 200
    assert response.json()["accepted"] is True
    assert response.json()["dokumen"]["status"] == "PERLU_TINJAUAN"