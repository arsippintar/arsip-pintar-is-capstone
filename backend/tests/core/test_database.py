from unittest.mock import AsyncMock, MagicMock
import pytest

from app.core import database as db_mod
from app.core.database import Base, get_db


@pytest.fixture
def mock_session_factory(mocker):
    """Membuat mock AsyncSession dan AsyncSessionLocal context manager."""
    mock_session = AsyncMock()

    # Simulasi async context manager: async with AsyncSessionLocal() as session:
    mock_cm = MagicMock()
    mock_cm.__aenter__ = AsyncMock(return_value=mock_session)
    mock_cm.__aexit__ = AsyncMock(return_value=None)

    mocker.patch.object(db_mod, "AsyncSessionLocal", return_value=mock_cm)
    return mock_session


# ==========================================
# Skenario 1: Jalur Sukses (Commit & Close)
# ==========================================
@pytest.mark.asyncio
async def test_get_db_jalur_sukses(mock_session_factory):
    gen = get_db()

    # Langkah 1: Ambil session dari yield
    session = await gen.__anext__()
    assert session is mock_session_factory

    # Langkah 2: Selesaikan generator tanpa error (StopAsyncIteration)
    with pytest.raises(StopAsyncIteration):
        await gen.__anext__()

    # Verifikasi: commit() dan close() terpanggil, rollback() tidak terpanggil
    mock_session_factory.commit.assert_awaited_once()
    mock_session_factory.rollback.assert_not_awaited()
    mock_session_factory.close.assert_awaited_once()


# ==========================================
# Skenario 2: Jalur Exception (Rollback, Raise & Close)
# ==========================================
@pytest.mark.asyncio
async def test_get_db_jalur_exception_rollback(mock_session_factory):
    gen = get_db()

    # Langkah 1: Ambil session dari yield
    session = await gen.__anext__()
    assert session is mock_session_factory

    # Langkah 2: Simulasikan error terjadi di tengah transaksi saat menggunakan session
    with pytest.raises(ValueError, match="Query gagal"):
        await gen.athrow(ValueError("Query gagal"))

    # Verifikasi: rollback() dan close() terpanggil, commit() tidak terpanggil
    mock_session_factory.rollback.assert_awaited_once()
    mock_session_factory.commit.assert_not_awaited()
    mock_session_factory.close.assert_awaited_once()


# ==========================================
# Verifikasi Tambahan: Declarative Base
# ==========================================
def test_declarative_base_metadata():
    assert hasattr(Base, "metadata")
