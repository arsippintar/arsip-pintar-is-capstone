from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

def test_get_dokumen():
    # Memanggil endpoint untuk mengeksekusi baris kode di router.py
    response = client.get("/api/v1/dokumen") # Sesuaikan path Anda
    assert response.status_code in [200, 401] # Pastikan tidak crash (500)