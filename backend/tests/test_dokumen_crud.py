from unittest.mock import patch, AsyncMock, MagicMock
import uuid
from datetime import datetime, timezone

# --- Helper: Buat Dummy ORM Dokumen ---
def create_dummy_doc(status="TERKLASIFIKASI"):
    doc = MagicMock()
    doc.id = uuid.uuid4()
    doc.id_user = uuid.uuid4()
    doc.id_label_final = 1 if status == "TERKLASIFIKASI" else None
    doc.nama_file_asli = "transkrip.pdf"
    doc.nama_file_sistem = "2026_11_SMT-7_TRANSKRIP.pdf"
    doc.path_minio = "user_dir/transkrip.pdf"
    doc.tipe_file = "application/pdf"
    doc.ukuran_byte = 102400
    doc.status = status
    doc.sumber_upload = "WEB"
    doc.waktu_upload = datetime.now(timezone.utc)
    doc.is_deleted = False
    
    # Mock relasi ORM agar tidak error saat diubah ke Pydantic oleh `_to_dokumen_out`
    doc.label.nama_label = "Transkrip" if status == "TERKLASIFIKASI" else None
    doc.ocr_metadata.label_prediksi.nama_label = "Transkrip"
    doc.ocr_metadata.hasil_akurasi = 0.95
    
    tag_link = MagicMock()
    tag_link.tag.nama_tag = "Akademik"
    doc.tag_links = [tag_link]
    return doc

# --- 1. Test List Dokumen ---
@patch("app.modules.dokumen.router.repo.list_dokumen", new_callable=AsyncMock)
def test_list_dokumen(mock_list, client):
    mock_list.return_value = ([create_dummy_doc()], 1)
    
    response = client.get("/api/dokumen?skip=0&limit=50")
    
    assert response.status_code == 200
    assert response.json()["total"] == 1
    assert len(response.json()["items"]) == 1
    assert response.json()["items"][0]["nama_file_asli"] == "transkrip.pdf"

# --- 2. Test List Perlu Tinjauan ---
@patch("app.modules.dokumen.router.repo.list_review_queue", new_callable=AsyncMock)
def test_list_perlu_tinjauan(mock_queue, client):
    mock_queue.return_value = [create_dummy_doc(status="PERLU_TINJAUAN")]
    
    response = client.get("/api/dokumen/perlu-tinjauan")
    
    assert response.status_code == 200
    assert len(response.json()["items"]) == 1
    assert response.json()["items"][0]["status"] == "PERLU_TINJAUAN"

# --- 3. Test Konfirmasi Label ---
@patch("app.modules.dokumen.router.repo.get_dokumen", new_callable=AsyncMock)
@patch("app.modules.dokumen.router.repo.set_dokumen_status", new_callable=AsyncMock)
@patch("app.modules.dokumen.router.repo.update_dokumen_metadata", new_callable=AsyncMock)
@patch("app.modules.dokumen.router._dokumen_to_pydantic", new_callable=AsyncMock)
def test_konfirmasi_label(mock_to_pydantic, mock_update_meta, mock_set_status, mock_get_doc, client):
    doc_id = str(uuid.uuid4())
    mock_get_doc.return_value = create_dummy_doc(status="PERLU_TINJAUAN")
    
    # Mock hasil kembalian akhir
    mock_to_pydantic.return_value = {"id": doc_id, "status": "TERKLASIFIKASI"}
    
    response = client.patch(
        f"/api/dokumen/{doc_id}/konfirmasi-label",
        json={"id_label_final": 2, "nama_file_sistem": "file_baru.pdf"}
    )
    
    assert response.status_code == 200
    assert response.json()["status"] == "TERKLASIFIKASI"

# --- 4. Test Get Detail Dokumen ---
@patch("app.modules.dokumen.router.repo.get_dokumen", new_callable=AsyncMock)
def test_get_dokumen_detail(mock_get, client):
    doc = create_dummy_doc()
    mock_get.return_value = doc
    
    response = client.get(f"/api/dokumen/{doc.id}")
    
    assert response.status_code == 200
    assert response.json()["id"] == str(doc.id)

# --- 5. Test Download Presigned URL ---
@patch("app.modules.dokumen.router.repo.get_dokumen", new_callable=AsyncMock)
@patch("app.modules.dokumen.router.presigned_get_url", new_callable=AsyncMock)
def test_get_download_url(mock_presigned, mock_get, client):
    doc = create_dummy_doc()
    mock_get.return_value = doc
    mock_presigned.return_value = "https://minio.arsip-pintar.local/download-link"
    
    response = client.get(f"/api/dokumen/{doc.id}/download-url")
    
    assert response.status_code == 200
    assert "url" in response.json()
    assert "expires_in" in response.json()

# --- 6. Test Edit Dokumen ---
@patch("app.modules.dokumen.router.repo.get_dokumen", new_callable=AsyncMock)
@patch("app.modules.dokumen.router.repo.update_dokumen_metadata", new_callable=AsyncMock)
@patch("app.modules.dokumen.router._dokumen_to_pydantic", new_callable=AsyncMock)
def test_edit_dokumen(mock_to_pydantic, mock_update, mock_get, client):
    doc_id = str(uuid.uuid4())
    mock_get.return_value = create_dummy_doc()
    mock_to_pydantic.return_value = {"id": doc_id, "nama_file_sistem": "edit_nama.pdf"}
    
    response = client.patch(
        f"/api/dokumen/{doc_id}",
        json={"nama_file_sistem": "edit_nama.pdf", "tags": ["Penting"]}
    )
    
    assert response.status_code == 200
    assert response.json()["nama_file_sistem"] == "edit_nama.pdf"

# --- 7. Test Delete Dokumen ---
@patch("app.modules.dokumen.router.repo.get_dokumen", new_callable=AsyncMock)
@patch("app.modules.dokumen.router.repo.soft_delete_dokumen", new_callable=AsyncMock)
@patch("app.modules.dokumen.router.minio_delete_object", new_callable=AsyncMock)
def test_delete_dokumen(mock_minio_delete, mock_soft_delete, mock_get, client):
    doc_id = str(uuid.uuid4())
    mock_get.return_value = create_dummy_doc()
    
    response = client.delete(f"/api/dokumen/{doc_id}")
    
    assert response.status_code == 204 # No Content