"""Test endpoint konfigurasi klasifikasi custom per-user.

DB di-mock penuh — jadi yang diuji adalah lapisan router: validasi payload,
status code, dan pemanggilan service/crud yang benar.
"""

from __future__ import annotations

import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
import pytest_asyncio
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.common.dependencies import CurrentUser, get_current_user, get_db, require_web_user
from app.modules.klasifikasi import crud as klasifikasi_crud
from app.modules.klasifikasi import router as klasifikasi_router_mod
from app.modules.klasifikasi.router import router

USER_ID = uuid.UUID("11111111-2222-3333-4444-555555555555")
KATEGORI_ID = uuid.UUID("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee")


@pytest.fixture
def mock_db():
    db = AsyncMock()
    db.commit = AsyncMock()
    db.flush = AsyncMock()
    db.delete = AsyncMock()
    db.refresh = AsyncMock()
    return db


@pytest.fixture
def current_user():
    return CurrentUser(
        user_id=str(USER_ID), email="mhs@kampus.ac.id", auth_method="jwt"
    )


@pytest_asyncio.fixture
async def client(mock_db, current_user):
    app = FastAPI()
    app.include_router(router, prefix="/api")
    app.dependency_overrides[get_db] = lambda: mock_db
    app.dependency_overrides[get_current_user] = lambda: current_user
    app.dependency_overrides[require_web_user] = lambda: current_user
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac


def _kategori(nama="Surat Pernyataan", keywords=None, is_active=True):
    return SimpleNamespace(
        id=KATEGORI_ID,
        nama=nama,
        keywords=keywords if keywords is not None else ["surat pernyataan", "pernyataan"],
        is_active=is_active,
        created_at=None,
        updated_at=None,
    )


def _settings_row(mode="MODEL", min_pct=40.0):
    return SimpleNamespace(mode=mode, min_keyword_percent=min_pct)


# ==========================================
# 1. Settings
# ==========================================
@pytest.mark.asyncio
async def test_settings_default_kalau_belum_diset(client, mocker):
    mocker.patch.object(
        klasifikasi_crud, "get_settings", AsyncMock(return_value=None)
    )
    mocker.patch.object(klasifikasi_crud, "list_categories", AsyncMock(return_value=[]))

    resp = await client.get("/api/klasifikasi/settings")

    assert resp.status_code == 200
    body = resp.json()
    assert body["mode"] == "MODEL"
    assert body["min_keyword_percent"] == 40.0
    assert body["kategori_custom_count"] == 0


@pytest.mark.asyncio
async def test_put_settings_mode_keyword(client, mocker):
    upsert = mocker.patch.object(
        klasifikasi_crud, "upsert_settings", AsyncMock(return_value=_settings_row())
    )
    mocker.patch.object(
        klasifikasi_crud, "get_settings", AsyncMock(return_value=_settings_row("KEYWORD", 55.0))
    )
    mocker.patch.object(
        klasifikasi_crud, "list_categories", AsyncMock(return_value=[_kategori()])
    )

    resp = await client.put(
        "/api/klasifikasi/settings", json={"mode": "KEYWORD", "min_keyword_percent": 55}
    )

    assert resp.status_code == 200
    assert upsert.await_args.kwargs["mode"] == "KEYWORD"
    assert upsert.await_args.kwargs["min_keyword_percent"] == 55
    body = resp.json()
    assert body["kategori_custom_count"] == 1
    assert body["total_keyword"] == 2


@pytest.mark.asyncio
async def test_put_settings_mode_tidak_valid_ditolak(client):
    resp = await client.put(
        "/api/klasifikasi/settings", json={"mode": "NGGAWUR", "min_keyword_percent": 40}
    )
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_put_settings_persen_diluar_rentang_ditolak(client):
    resp = await client.put(
        "/api/klasifikasi/settings", json={"mode": "KEYWORD", "min_keyword_percent": 150}
    )
    assert resp.status_code == 422


# ==========================================
# 2. Kategori custom
# ==========================================
@pytest.mark.asyncio
async def test_list_kategori(client, mocker):
    mocker.patch.object(
        klasifikasi_crud, "list_categories", AsyncMock(return_value=[_kategori()])
    )

    resp = await client.get("/api/klasifikasi/kategori")

    assert resp.status_code == 200
    body = resp.json()
    assert len(body) == 1
    assert body[0]["nama"] == "Surat Pernyataan"
    assert body[0]["keywords"] == ["surat pernyataan", "pernyataan"]


@pytest.mark.asyncio
async def test_create_kategori(client, mocker):
    mocker.patch.object(klasifikasi_crud, "category_exists", AsyncMock(return_value=False))
    create = mocker.patch.object(
        klasifikasi_crud, "create_category", AsyncMock(return_value=_kategori())
    )

    resp = await client.post(
        "/api/klasifikasi/kategori",
        json={"nama": "Surat Pernyataan", "keywords": ["a", "b"], "is_active": True},
    )

    assert resp.status_code == 201
    assert create.await_args.kwargs["nama"] == "Surat Pernyataan"
    assert create.await_args.kwargs["keywords"] == ["a", "b"]


@pytest.mark.asyncio
async def test_create_kategori_nama_kosong_ditolak(client):
    resp = await client.post(
        "/api/klasifikasi/kategori", json={"nama": "   ", "keywords": []}
    )
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_create_kategori_nama_duplikat_409(client, mocker):
    mocker.patch.object(klasifikasi_crud, "category_exists", AsyncMock(return_value=True))

    resp = await client.post(
        "/api/klasifikasi/kategori", json={"nama": "Surat Pernyataan", "keywords": []}
    )

    assert resp.status_code == 409


@pytest.mark.asyncio
async def test_update_kategori(client, mocker):
    row = _kategori()
    mocker.patch.object(klasifikasi_crud, "get_category", AsyncMock(return_value=row))
    mocker.patch.object(klasifikasi_crud, "category_exists", AsyncMock(return_value=False))
    update = mocker.patch.object(
        klasifikasi_crud, "update_category", AsyncMock(return_value=row)
    )

    resp = await client.patch(
        f"/api/klasifikasi/kategori/{KATEGORI_ID}",
        json={"nama": "Surat Pernyataan Baru", "keywords": ["x"], "is_active": False},
    )

    assert resp.status_code == 200
    assert update.await_args.kwargs["nama"] == "Surat Pernyataan Baru"
    assert update.await_args.kwargs["is_active"] is False


@pytest.mark.asyncio
async def test_update_kategori_tidak_ada_404(client, mocker):
    mocker.patch.object(klasifikasi_crud, "get_category", AsyncMock(return_value=None))

    resp = await client.patch(
        f"/api/klasifikasi/kategori/{KATEGORI_ID}",
        json={"nama": "X", "keywords": [], "is_active": True},
    )

    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_update_kategori_id_tidak_valid_400(client):
    resp = await client.patch(
        "/api/klasifikasi/kategori/bukan-uuid", json={"nama": "X", "keywords": []}
    )
    assert resp.status_code == 400


@pytest.mark.asyncio
async def test_delete_kategori(client, mocker):
    row = _kategori()
    mocker.patch.object(klasifikasi_crud, "get_category", AsyncMock(return_value=row))
    delete = mocker.patch.object(klasifikasi_crud, "delete_category", AsyncMock())

    resp = await client.delete(f"/api/klasifikasi/kategori/{KATEGORI_ID}")

    assert resp.status_code == 204
    assert delete.await_count == 1


@pytest.mark.asyncio
async def test_delete_kategori_tidak_ada_404(client, mocker):
    mocker.patch.object(klasifikasi_crud, "get_category", AsyncMock(return_value=None))

    resp = await client.delete(f"/api/klasifikasi/kategori/{KATEGORI_ID}")

    assert resp.status_code == 404


# ==========================================
# 3. Tes klasifikasi
# ==========================================
@pytest.mark.asyncio
async def test_tes_klasifikasi_menghitung_persen(client, mocker):
    mocker.patch.object(
        klasifikasi_crud, "get_settings", AsyncMock(return_value=_settings_row("KEYWORD", 40.0))
    )
    mocker.patch.object(klasifikasi_crud, "build_specs", AsyncMock(return_value=[]))

    resp = await client.post(
        "/api/klasifikasi/tes",
        json={"teks": "Kartu Rencana Studi KRS semester satu mata kuliah"},
    )

    assert resp.status_code == 200
    body = resp.json()
    # Kategori sistem tetap ikutdespite tidak ada kategori custom.
    assert body["label"] == "KRS"
    assert body["is_valid"] is True
    assert body["skor_per_kategori"][0]["nama"] == "KRS"
    assert body["skor_per_kategori"][0]["persen"] > 0


@pytest.mark.asyncio
async def test_tes_klasifikasi_tteks_kosong_422(client):
    resp = await client.post("/api/klasifikasi/tes", json={"teks": ""})
    assert resp.status_code == 422


# ==========================================
# 4. Rincian klasifikasi dokumen
# ==========================================
@pytest.mark.asyncio
async def test_rincian_null_kalau_tidak_ada(client, mocker):
    mocker.patch.object(klasifikasi_crud, "get_detail", AsyncMock(return_value=None))

    resp = await client.get(f"/api/klasifikasi/rincian/{uuid.uuid4()}")

    assert resp.status_code == 200
    assert resp.json()["rincian"] is None


@pytest.mark.asyncio
async def test_rincian_milik_user_lain_404(client, mocker):
    row = SimpleNamespace(
        id_user=uuid.uuid4(),
        mode="KEYWORD",
        kategori_terpilih="KRS",
        persen_kecocokan=80.0,
        keyword_cocok=["krs"],
        rincian_kategori=[],
        created_at=None,
    )
    mocker.patch.object(klasifikasi_crud, "get_detail", AsyncMock(return_value=row))

    resp = await client.get(f"/api/klasifikasi/rincian/{uuid.uuid4()}")

    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_rincian_milik_sendiri(client, mocker):
    row = SimpleNamespace(
        id_user=USER_ID,
        mode="KEYWORD",
        kategori_terpilih="KRS",
        persen_kecocokan=80.0,
        keyword_cocok=["krs", "semester"],
        rincian_kategori=[
            {"nama": "KRS", "persen": 80.0, "keyword_cocok": ["krs"], "total_keyword": 5}
        ],
        created_at=None,
    )
    mocker.patch.object(klasifikasi_crud, "get_detail", AsyncMock(return_value=row))

    resp = await client.get(f"/api/klasifikasi/rincian/{uuid.uuid4()}")

    assert resp.status_code == 200
    rincian = resp.json()["rincian"]
    assert rincian["kategori_terpilih"] == "KRS"
    assert rincian["persen_kecocokan"] == 80.0
    assert rincian["keyword_cocok"] == ["krs", "semester"]


@pytest.mark.asyncio
async def test_endpoint_klasifikasi_terdaftar_di_app_utama():
    """Pastikan router klasifikasi benar-benar ter-mount di app utama."""
    from app.main import app

    paths = app.openapi()["paths"]
    assert "/api/klasifikasi/settings" in paths
    assert "/api/klasifikasi/kategori" in paths
    assert "/api/klasifikasi/tes" in paths
    # Router/module tidak boleh import siklik ke core.
    assert klasifikasi_router_mod.router is router
