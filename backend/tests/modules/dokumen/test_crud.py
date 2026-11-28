import uuid
from unittest.mock import AsyncMock, MagicMock
import pytest

from app.core.security import hash_otp
from app.modules.dokumen import crud, models as m


def _mock_scalar_result(value):
    """Helper membuat hasil eksekusi SQLAlchemy dengan .scalar_one_or_none() / .scalar_one()."""
    res = MagicMock()
    res.scalar_one_or_none.return_value = value
    res.scalar_one.return_value = value
    res.scalars.return_value.all.return_value = value if isinstance(value, list) else [value]
    res.scalars.return_value.first.return_value = value
    return res


@pytest.fixture
def mock_db():
    db = AsyncMock()
    db.add = MagicMock()
    db.delete = AsyncMock()
    db.flush = AsyncMock()
    db.commit = AsyncMock()
    return db


# ==========================================
# 1. Pengujian Fungsi Baru: hard_delete_dokumen
# ==========================================
@pytest.mark.asyncio
async def test_hard_delete_dokumen_semua_cabang(mock_db, mocker):
    uid = uuid.uuid4()
    doc_id = uuid.uuid4()
    mock_minio_del = mocker.patch.object(crud, "delete_object", new_callable=AsyncMock)

    # Cabang 1: Dokumen tidak ditemukan -> return False
    mock_db.execute.return_value = _mock_scalar_result(None)
    assert await crud.hard_delete_dokumen(mock_db, doc_id, uid) is False
    mock_minio_del.assert_not_awaited()
    mock_db.delete.assert_not_awaited()

    # Cabang 2: Dokumen ditemukan dengan path_minio & pengembalian kuota (termasuk guard tidak negatif)
    dok_obj = MagicMock(
        id=doc_id,
        id_user=uid,
        path_minio="users/1/dokumen/krs.pdf",
        minio_object_key="users/1/dokumen/krs.pdf",
        ukuran_byte=5000,
        ukuran_byte_kompresi=5000,
        ukuran_byte_asli=8000,
    )
    user_obj = m.User(
        id=uid,
        nama="Aulia",
        email="aulia@mail.com",
        password_hash="h",
        penyimpanan_terpakai_byte=3000,  # Sengaja lebih kecil dari 5000 untuk uji max(0, ...)
    )
    mock_db.execute.side_effect = [_mock_scalar_result(dok_obj), _mock_scalar_result(user_obj)]

    assert await crud.hard_delete_dokumen(mock_db, doc_id, uid) is True
    mock_minio_del.assert_awaited_once_with("users/1/dokumen/krs.pdf")
    assert user_obj.penyimpanan_terpakai_byte == 0  # Terjaga tidak minus
    mock_db.delete.assert_awaited_once_with(dok_obj)
    mock_db.commit.assert_awaited_once()

    # Cabang 3: Dokumen ditemukan tanpa object_key (skip delete_object MinIO)
    mock_minio_del.reset_mock()
    mock_db.delete.reset_mock()
    dok_no_key = MagicMock(
        id=doc_id,
        id_user=uid,
        path_minio=None,
        minio_object_key=None,
        ukuran_byte=0,
        ukuran_byte_kompresi=0,
        ukuran_byte_asli=0,
    )
    mock_db.execute.side_effect = [_mock_scalar_result(dok_no_key), _mock_scalar_result(user_obj)]
    assert await crud.hard_delete_dokumen(mock_db, doc_id, uid) is True
    mock_minio_del.assert_not_awaited()
    mock_db.delete.assert_awaited_once_with(dok_no_key)


# ==========================================
# 2. Labels & Tags (Cabang Ada vs Buat Baru)
# ==========================================
@pytest.mark.asyncio
async def test_get_or_create_label_dan_default(mock_db):
    existing = m.Label(id_label=1, nama_label="KRS")

    mock_db.execute.return_value = _mock_scalar_result(existing)
    res1 = await crud.get_or_create_label(mock_db, "KRS")
    assert res1 is existing
    mock_db.add.assert_not_called()

    mock_db.execute.return_value = _mock_scalar_result(None)
    res2 = await crud.get_or_create_label(mock_db, "Sertifikat")
    assert res2.nama_label == "Sertifikat"
    mock_db.add.assert_called_once()
    mock_db.flush.assert_awaited_once()

    await crud.ensure_default_labels(mock_db)
    assert mock_db.execute.call_count == 6


@pytest.mark.asyncio
async def test_get_or_create_tag_dan_list(mock_db):
    uid = uuid.uuid4()
    existing_tag = m.Tag(id_tag=10, nama_tag="Skripsi", id_user=uid)

    mock_db.execute.return_value = _mock_scalar_result(existing_tag)
    assert await crud.get_or_create_tag(mock_db, uid, "Skripsi") is existing_tag

    mock_db.execute.return_value = _mock_scalar_result(None)
    new_tag = await crud.get_or_create_tag(mock_db, uid, "Semester 7")
    assert new_tag.nama_tag == "Semester 7"
    mock_db.add.assert_called_once()

    mock_db.execute.return_value = _mock_scalar_result([existing_tag])
    tags = await crud.list_user_tags(mock_db, uid)
    assert len(tags) == 1


# ==========================================
# 3. Users, Storage Stats & API Keys
# ==========================================
@pytest.mark.asyncio
async def test_user_crud_dan_update_profile(mock_db):
    uid = uuid.uuid4()
    user = m.User(id=uid, nama="Aulia", email="aulia@mail.com", password_hash="h1")

    created = await crud.create_user(mock_db, "Aulia", "aulia@mail.com", "h1", 1000)
    assert created.email == "aulia@mail.com"

    mock_db.execute.reset_mock()
    mock_db.execute.return_value = _mock_scalar_result(user)
    res_no_change = await crud.update_user_profile(mock_db, uid)
    assert res_no_change is user
    assert mock_db.execute.call_count == 1

    mock_db.execute.reset_mock()
    mock_db.execute.side_effect = [MagicMock(), _mock_scalar_result(user)]
    await crud.update_user_profile(
        mock_db, uid, nama="Aulia Baru", email="baru@mail.com", semester="6"
    )
    assert mock_db.execute.call_count == 2

    mock_db.execute.side_effect = None
    mock_db.execute.return_value = MagicMock(rowcount=1)
    assert await crud.update_user_password(mock_db, uid, "new_hash") is True

    mock_db.execute.return_value = MagicMock(rowcount=0)
    assert await crud.update_user_password(mock_db, uid, "new_hash") is False


@pytest.mark.asyncio
async def test_storage_stats_dan_category_stats(mock_db):
    uid = uuid.uuid4()

    mock_db.execute.return_value = _mock_scalar_result(None)
    assert await crud.storage_stats(mock_db, uid) == (0, 0, 0)

    user = m.User(
        id=uid,
        nama="Aulia",
        email="a@mail.com",
        password_hash="h",
        penyimpanan_terpakai_byte=2048,
        kuota_penyimpanan_byte=10240,
    )
    mock_db.execute.side_effect = [_mock_scalar_result(user), _mock_scalar_result(5)]
    assert await crud.storage_stats(mock_db, uid) == (2048, 10240, 5)

    mock_db.execute.side_effect = None
    row1 = MagicMock(label="KRS", cnt=2, total_bytes=4096)
    res_cat = MagicMock()
    res_cat.fetchall.return_value = [row1]
    mock_db.execute.return_value = res_cat
    assert await crud.category_stats(mock_db, uid) == [("KRS", 2, 4096)]


@pytest.mark.asyncio
async def test_api_keys_crud(mock_db):
    uid = uuid.uuid4()
    key_row = await crud.create_api_key(mock_db, uid, "apk_plain_secret")
    assert key_row.api_key != "apk_plain_secret"

    mock_db.execute.return_value = _mock_scalar_result(key_row)
    assert await crud.find_active_api_key(mock_db, "apk_plain_secret") is key_row

    await crud.touch_api_key(mock_db, 1)

    mock_db.execute.return_value = _mock_scalar_result([key_row])
    assert len(await crud.list_api_keys(mock_db, uid)) == 1

    mock_db.execute.return_value = MagicMock(rowcount=1)
    assert await crud.deactivate_api_key(mock_db, uid, 1) is True


# ==========================================
# 4. Dokumen CRUD, Filter, Search Fulltext & Soft Delete
# ==========================================
@pytest.mark.asyncio
async def test_create_dokumen_with_metadata_skenario(mock_db, mocker):
    uid = uuid.uuid4()
    lbl_krs = m.Label(id_label=1, nama_label="KRS")
    lbl_khs = m.Label(id_label=2, nama_label="KHS")
    tag_obj = m.Tag(id_tag=9, nama_tag="Ganjil", id_user=uid)

    mocker.patch.object(crud, "get_or_create_label", side_effect=[lbl_khs, lbl_krs, lbl_krs])
    mocker.patch.object(crud, "get_or_create_tag", return_value=tag_obj)
    mock_inc = mocker.patch.object(crud, "increment_used_storage", new_callable=AsyncMock)

    doc1 = await crud.create_dokumen_with_metadata(
        mock_db,
        user_id=uid,
        label_name="KHS",
        label_prediksi_name="KRS",
        nama_file_asli="khs.pdf",
        nama_file_sistem="sys_khs.pdf",
        path_minio="users/1/khs.pdf",
        tipe_file="application/pdf",
        ukuran_byte=5000,
        sumber_upload="WEB",
        ocr_text="Kartu Hasil Studi",
        confidence=0.88,
        status="TERKLASIFIKASI",
        tag_names=["Ganjil", "  Ganjil ", ""],
    )
    assert doc1.id_label_final == 2
    mock_inc.assert_awaited_once_with(mock_db, uid, 5000)

    doc2 = await crud.create_dokumen_with_metadata(
        mock_db,
        user_id=uid,
        label_name=None,
        label_prediksi_name="KRS",
        nama_file_asli="scan.png",
        nama_file_sistem="sys_scan.png",
        path_minio="users/1/scan.png",
        tipe_file="image/png",
        ukuran_byte=1200,
        sumber_upload="EXTENSION",
        ocr_text="Teks blur",
        confidence=0.45,
        status="PERLU_TINJAUAN",
        tag_names=None,
    )
    assert doc2.id_label_final is None


@pytest.mark.asyncio
async def test_list_search_fulltext_update_dan_soft_delete(mock_db, mocker):
    uid = uuid.uuid4()
    doc = m.Dokumen(
        id=uuid.uuid4(),
        id_user=uid,
        id_label_final=1,
        nama_file_asli="krs.pdf",
        nama_file_sistem="sys_krs.pdf",
        path_minio="p",
        tipe_file="application/pdf",
        ukuran_byte=100,
        sumber_upload="WEB",
    )

    mock_db.execute.side_effect = [_mock_scalar_result(1), _mock_scalar_result([doc])]
    items, total = await crud.list_dokumen(
        mock_db, uid, label_id=1, status="TERKLASIFIKASI", include_deleted=False
    )
    assert total == 1
    assert items == [doc]

    mock_db.execute.side_effect = [_mock_scalar_result(1), _mock_scalar_result([doc])]
    items2, total2 = await crud.list_dokumen(mock_db, uid, include_deleted=True)
    assert total2 == 1

    mock_db.execute.side_effect = None
    mock_db.execute.return_value = _mock_scalar_result(doc)
    assert await crud.get_dokumen(mock_db, doc.id, uid) is doc
    mock_db.execute.return_value = _mock_scalar_result([doc])
    assert await crud.list_review_queue(mock_db, uid) == [doc]
    assert await crud.search_by_name(mock_db, uid, "krs") == [doc]
    assert await crud.search_by_label_and_tag(mock_db, uid, label_id=1, tag_id=2) == [doc]
    assert await crud.search_by_label_and_tag(mock_db, uid, label_id=None, tag_id=None) == [doc]
    # Search fulltext hybrid
    fts_row = MagicMock(id=doc.id, snippet="KRS Semester 5")
    fts_res = MagicMock()
    fts_res.fetchall.return_value = [fts_row]
    mock_db.execute.side_effect = [fts_res, _mock_scalar_result(doc)]
    pairs = await crud.search_fulltext(mock_db, uid, "KRS")
    assert pairs == [(doc, "KRS Semester 5")]
    mock_db.execute.side_effect = None
    await crud.set_dokumen_status(mock_db, doc, status="TERKLASIFIKASI", id_label_final=2)
    assert doc.status == "TERKLASIFIKASI"
    mocker.patch.object(crud, "get_or_create_tag", return_value=m.Tag(id_tag=5, nama_tag="Baru", id_user=uid))
    await crud.update_dokumen_metadata(
    mock_db, doc, nama_file_sistem="krs_revisi.pdf", id_label_final=3, tags=["Baru"]
    )
    assert doc.nama_file_sistem == "krs_revisi.pdf"
    
@pytest.mark.asyncio
async def test_verify_otp_semua_jalur(mock_db):
    email = "mhs@kampus.ac.id"
    rec_created = await crud.create_email_verification(mock_db, email, "123456")
    assert rec_created.otp_hash == hash_otp("123456")

    mock_db.execute.return_value = _mock_scalar_result(None)
    assert await crud.verify_otp(mock_db, email, "123456") is False

    rec_max = m.EmailVerification(
        email=email, otp_hash=hash_otp("123456"), attempts=5, is_used=False
    )
    mock_db.execute.return_value = _mock_scalar_result(rec_max)
    assert await crud.verify_otp(mock_db, email, "123456", max_attempts=5) is False
    assert rec_max.is_used is True

    rec_wrong = m.EmailVerification(
        email=email, otp_hash=hash_otp("123456"), attempts=1, is_used=False
    )
    mock_db.execute.return_value = _mock_scalar_result(rec_wrong)
    assert await crud.verify_otp(mock_db, email, "000000") is False
    assert rec_wrong.attempts == 2
    assert rec_wrong.is_used is False

    rec_valid = m.EmailVerification(
        email=email, otp_hash=hash_otp("123456"), attempts=0, is_used=False
    )
    mock_db.execute.return_value = _mock_scalar_result(rec_valid)
    assert await crud.verify_otp(mock_db, email, "123456") is True
    assert rec_valid.is_used is True

    mock_db.execute.return_value = MagicMock(rowcount=1)
    assert await crud.activate_user(mock_db, email) is True
