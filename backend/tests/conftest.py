import pytest
from unittest.mock import patch, AsyncMock
from fastapi.testclient import TestClient
import uuid

# Import dependencies dari aplikasi Anda
from app.main import app
from app.common.dependencies import get_db, get_current_user, require_web_user, CurrentUser

@pytest.fixture(autouse=True)
def mock_lifespan_services():
    """Mematikan MinIO dan pemuatan model AI saat TestClient berjalan"""
    with patch("app.main.ensure_bucket", new_callable=AsyncMock), \
         patch("app.main.warmup"):
        yield

@pytest.fixture
def mock_db_session():
    """Mock objek AsyncSession SQLAlchemy"""
    return AsyncMock()

@pytest.fixture
def mock_user():
    """Data user palsu untuk simulasi login"""
    return CurrentUser(
        user_id="12345678-1234-5678-1234-567812345678",
        email="test@arsip-pintar.com",
        auth_method="jwt"
    )

@pytest.fixture
def client(mock_db_session, mock_user):
    """Fixture utama untuk memanggil endpoint FastAPI"""
    
    def override_get_db():
        yield mock_db_session
        
    def override_get_current_user():
        return mock_user

    # Ganti dependency asli dengan versi mock
    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_user] = override_get_current_user
    app.dependency_overrides[require_web_user] = override_get_current_user

    with TestClient(app) as c:
        yield c

    # Bersihkan override setelah tes selesai
    app.dependency_overrides.clear()