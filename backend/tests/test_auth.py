from unittest.mock import patch, AsyncMock
import uuid

# --- 1. Test Register ---
@patch("app.modules.dokumen.router.repo.get_user_by_email", new_callable=AsyncMock)
@patch("app.modules.dokumen.router.repo.create_user", new_callable=AsyncMock)
@patch("app.modules.dokumen.router.repo.ensure_default_labels", new_callable=AsyncMock)
@patch("app.modules.dokumen.router.repo.create_email_verification", new_callable=AsyncMock)
@patch("app.modules.dokumen.router.send_email_otp", new_callable=AsyncMock)
def test_register_success(
    mock_send_email, mock_create_otp, mock_labels, mock_create_user, mock_get_email, client
):
    # Skenario: Email belum terdaftar
    mock_get_email.return_value = None
    
    # Skenario: Buat user berhasil
    mock_user = AsyncMock()
    mock_user.id = uuid.uuid4()
    mock_user.email = "baru@arsip.com"
    mock_create_user.return_value = mock_user

    response = client.post("/api/auth/register", json={
        "nama": "User Baru",
        "email": "baru@arsip.com",
        "password": "password1234"
    })

    assert response.status_code == 201
    assert response.json()["email"] == "baru@arsip.com"
    assert "berhasil" in response.json()["message"].lower()

# --- 2. Test Get Profile (Auth Me) ---
@patch("app.modules.dokumen.router.repo.get_user_by_id", new_callable=AsyncMock)
def test_auth_me_success(mock_get_user, client):
    # Siapkan data kembalian dari DB
    mock_user = AsyncMock()
    mock_user.id = uuid.UUID("12345678-1234-5678-1234-567812345678")
    mock_user.nama = "Umar Abdul Aziz"
    mock_user.email = "test@arsip-pintar.com"
    mock_user.semester = "7"
    mock_user.is_active = True
    mock_user.kuota_penyimpanan_byte = 15000000
    mock_user.penyimpanan_terpakai_byte = 5000000
    
    # Supaya format waktu tidak error saat diubah jadi ISO format
    from datetime import datetime, timezone
    mock_user.created_at = datetime.now(timezone.utc)
    
    mock_get_user.return_value = mock_user

    # Request ke endpoint (akan otomatis menggunakan mock_user dari conftest)
    response = client.get("/api/auth/me")
    
    assert response.status_code == 200
    assert response.json()["nama"] == "Umar Abdul Aziz"
    assert response.json()["semester"] == "7"

# --- 3. Test Generate API Key ---
@patch("app.modules.dokumen.router.repo.create_api_key", new_callable=AsyncMock)
def test_create_api_key(mock_create_key, client):
    # Mock data tabel API Key yang dikembalikan crud
    mock_row = AsyncMock()
    mock_row.id_api_key = 1
    
    from datetime import datetime, timezone
    mock_row.created_at = datetime.now(timezone.utc)
    
    mock_create_key.return_value = mock_row

    response = client.post("/api/auth/api-keys")

    assert response.status_code == 200
    assert "plain_key" in response.json()
    assert response.json()["id_api_key"] == 1