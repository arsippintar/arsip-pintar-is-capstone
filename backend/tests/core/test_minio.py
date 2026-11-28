import io
from unittest.mock import MagicMock, PropertyMock
import pytest
from minio.error import S3Error

from app.core import minio as minio_mod
from app.core.config import settings
from app.core.minio import (
    MinioUnavailable,
    _get_client,
    _resolve_endpoint,
    _swap_endpoint_for_public,
    abort_multipart_upload,
    build_object_key,
    build_project_key,
    complete_multipart_upload,
    create_multipart_upload,
    delete_object,
    ensure_bucket,
    presigned_get_url,
    presigned_put_url,
    presigned_upload_part_url,
    stream_object,
    upload_object,
)


def _buat_s3_error(code="InternalError", message="Gagal S3"):
    # Gunakan keyword arguments atau object S3Error yang valid
    err = S3Error(
        code=code,
        message=message,
        resource="/bucket/key",
        request_id="req-1",
        host_id="host-1",
        response=MagicMock(),
    )
    return err


@pytest.fixture(autouse=True)
def reset_minio_state(monkeypatch):
    """Reset singleton _client dan _skip_until sebelum tiap tes."""
    monkeypatch.setattr(minio_mod, "_client", None)
    monkeypatch.setattr(minio_mod, "_skip_until", 0.0)
    monkeypatch.setattr(settings, "MINIO_ENABLED", True)
    monkeypatch.setattr(settings, "MINIO_ENDPOINT", "http://minio:9000/")
    monkeypatch.setattr(settings, "MINIO_BUCKET", "arsip-test")
    monkeypatch.setattr(settings, "MINIO_SECURE", False)
    monkeypatch.setattr(settings, "MINIO_REGION", "us-east-1")
    monkeypatch.setattr(settings, "PRESIGNED_EXPIRES_SECONDS", 3600)


@pytest.fixture
def mock_minio_client(monkeypatch):
    client = MagicMock()
    monkeypatch.setattr(minio_mod, "_get_client", lambda: client)
    return client


def _set_public_endpoint(mocker, value: str):
    """Helper untuk mem-patch @property minio_public_endpoint pada Settings."""
    mocker.patch.object(
        type(settings),
        "minio_public_endpoint",
        new_callable=PropertyMock,
        return_value=value,
    )


# ==========================================
# 1. Endpoint, Client & Object Key Builders
# ==========================================
def test_resolve_endpoint_dan_get_client(mocker, monkeypatch):
    monkeypatch.setattr(settings, "MINIO_ENDPOINT", "https://storage.internal")
    monkeypatch.setattr(settings, "MINIO_SECURE", True)
    host, secure = _resolve_endpoint()
    assert host == "storage.internal"
    assert secure is True

    mock_minio_cls = mocker.patch("app.core.minio.Minio")
    c1 = _get_client()
    c2 = _get_client()
    assert c1 is c2
    mock_minio_cls.assert_called_once()


def test_swap_endpoint_for_public(mocker):
    url_asli = "http://minio:9000/arsip-test/file.pdf?X-Amz-Signature=abc"

    # Cabang 1: public endpoint kosong -> kembalikan URL asli
    _set_public_endpoint(mocker, "")
    assert _swap_endpoint_for_public(url_asli) == url_asli

    # Cabang 2: public endpoint diisi dengan skema https://
    _set_public_endpoint(mocker, "https://cdn.arsip.id")
    hasil = _swap_endpoint_for_public(url_asli)
    assert hasil == "http://cdn.arsip.id/arsip-test/file.pdf?X-Amz-Signature=abc"

# def test_swap_endpoint_for_public(mocker):
#     url_asli = "http://minio:9000/arsip-test/file.pdf?X-Amz-Signature=abc"

#     # Cabang 1: public endpoint kosong -> kembalikan URL asli
#     _set_public_endpoint(mocker, "")
#     assert _swap_endpoint_for_public(url_asli) == url_asli

#     # Cabang 2: public endpoint diisi dengan skema https://
#     _set_public_endpoint(mocker, "https://arsip.id")
#     hasil = _swap_endpoint_for_public(url_asli)
#     assert hasil == "http://cdn.arsip.id/arsip-test/file.pdf?X-Amz-Signature=abc"



def test_build_keys():
    key1 = build_object_key("usr_1", "../../rahasia/krs.pdf")
    assert key1.startswith("users/usr_1/dokumen/")
    assert key1.endswith("_.._.._rahasia_krs.pdf")

    key_kosong = build_object_key("usr_1", "   ")
    assert key_kosong.endswith("_file")

    proj_key = build_project_key("usr_1", "proj_9", "\\src\\main.py")
    assert proj_key == "users/usr_1/projects/proj_9/src/main.py"


# ==========================================
# 2. ensure_bucket & Mekanisme Cooldown
# ==========================================
@pytest.mark.asyncio
async def test_ensure_bucket_skenario(mock_minio_client, monkeypatch, mocker):
    # Cabang 1: MINIO_ENABLED = False
    monkeypatch.setattr(settings, "MINIO_ENABLED", False)
    await ensure_bucket()
    mock_minio_client.bucket_exists.assert_not_called()

    # Cabang 2: Bucket belum ada -> buat bucket baru
    monkeypatch.setattr(settings, "MINIO_ENABLED", True)
    mock_minio_client.bucket_exists.return_value = False
    await ensure_bucket()
    mock_minio_client.make_bucket.assert_called_once_with("arsip-test")

    # Cabang 3: S3Error -> aktifkan cooldown 60 detik
    mock_time = mocker.patch("app.core.minio._time.time", return_value=1000.0)
    mock_minio_client.bucket_exists.side_effect = _buat_s3_error()
    await ensure_bucket()
    assert minio_mod._skip_until == 1060.0

    # Cabang 4: Dipanggil lagi saat masa cooldown (detik 1020) -> langsung skip
    mock_minio_client.bucket_exists.reset_mock()
    mock_time.return_value = 1020.0
    await ensure_bucket()
    mock_minio_client.bucket_exists.assert_not_called()

    # Cabang 5: Exception umum setelah cooldown habis (detik 1070)
    mock_time.return_value = 1070.0
    mock_minio_client.bucket_exists.side_effect = RuntimeError("Connection refused")
    await ensure_bucket()
    assert minio_mod._skip_until == 1130.0


# ==========================================
# 3. Upload, Delete, Presigned URLs & Stream
# ==========================================
@pytest.mark.asyncio
async def test_upload_object_skenario(mock_minio_client, monkeypatch):
    buf = io.BytesIO(b"isi dokumen")

    await upload_object("key/doc.pdf", buf, 11, "application/pdf")
    mock_minio_client.put_object.assert_called_once()

    mock_minio_client.put_object.side_effect = _buat_s3_error()
    with pytest.raises(MinioUnavailable, match="Upload MinIO gagal"):
        await upload_object("key/doc.pdf", buf, 11)

    monkeypatch.setattr(settings, "MINIO_ENABLED", False)
    with pytest.raises(MinioUnavailable, match="dinonaktifkan"):
        await upload_object("key/doc.pdf", buf, 11)


@pytest.mark.asyncio
async def test_delete_object_skenario(mock_minio_client, monkeypatch):
    await delete_object("key/doc.pdf")
    mock_minio_client.remove_object.assert_called_once_with("arsip-test", "key/doc.pdf")

    # Error NoSuchKey diabaikan (tidak raise exception)
    mock_minio_client.remove_object.side_effect = _buat_s3_error(code="NoSuchKey")
    await delete_object("key/hilang.pdf")

    # Error S3 lain melempar MinioUnavailable
    mock_minio_client.remove_object.side_effect = _buat_s3_error(code="AccessDenied")
    with pytest.raises(MinioUnavailable, match="Hapus MinIO gagal"):
        await delete_object("key/terlarang.pdf")

    monkeypatch.setattr(settings, "MINIO_ENABLED", False)
    await delete_object("key/doc.pdf")


@pytest.mark.asyncio
async def test_presigned_get_dan_put_url(mock_minio_client, mocker, monkeypatch):
    _set_public_endpoint(mocker, "public.minio.local")
    mock_minio_client.presigned_get_object.return_value = "http://minio:9000/get-url"
    mock_minio_client.presigned_put_object.return_value = "http://minio:9000/put-url"

    assert await presigned_get_url("k1", expires_seconds=120) == "http://public.minio.local/get-url"
    assert await presigned_put_url("k1") == "http://public.minio.local/put-url"

    mock_minio_client.presigned_get_object.side_effect = _buat_s3_error()
    with pytest.raises(MinioUnavailable):
        await presigned_get_url("k1")

    mock_minio_client.presigned_put_object.side_effect = _buat_s3_error()
    with pytest.raises(MinioUnavailable):
        await presigned_put_url("k1")

    monkeypatch.setattr(settings, "MINIO_ENABLED", False)
    with pytest.raises(MinioUnavailable):
        await presigned_get_url("k1")
    with pytest.raises(MinioUnavailable):
        await presigned_put_url("k1")


@pytest.mark.asyncio
async def test_stream_object(mock_minio_client, monkeypatch):
    mock_resp = MagicMock()
    mock_resp.read.side_effect = [b"chunk1_", b"chunk2", b""]
    mock_minio_client.get_object.return_value = mock_resp

    chunks = [c async for c in stream_object("key/besar.pdf")]
    assert chunks == [b"chunk1_", b"chunk2"]
    mock_resp.close.assert_called_once()
    mock_resp.release_conn.assert_called_once()

    monkeypatch.setattr(settings, "MINIO_ENABLED", False)
    with pytest.raises(MinioUnavailable):
        async for _ in stream_object("key/besar.pdf"):
            pass


# ==========================================
# 4. Multipart Upload Skenario
# ==========================================
@pytest.mark.asyncio
async def test_multipart_upload_flow(mock_minio_client, mocker, monkeypatch):
    _set_public_endpoint(mocker, "")

    # 1. Create multipart jalur utama
    mock_minio_client.presigned_initiate_multipart_upload_form.return_value = "upload-id-1"
    assert await create_multipart_upload("k/big.zip") == "upload-id-1"

    # 2. Create multipart fallback ke initiate_multipart_upload saat AttributeError
    mock_minio_client.presigned_initiate_multipart_upload_form.side_effect = AttributeError()
    mock_init_res = MagicMock(upload_id="upload-id-fallback")
    mock_minio_client.initiate_multipart_upload.return_value = mock_init_res
    assert await create_multipart_upload("k/big.zip") == "upload-id-fallback"

    # 3. Create multipart gagal total -> MinioUnavailable
    mock_minio_client.initiate_multipart_upload.side_effect = _buat_s3_error()
    with pytest.raises(MinioUnavailable, match="Initiate multipart gagal"):
        await create_multipart_upload("k/big.zip")

    # 4. Presigned upload part URL (sukses & gagal)
    mock_minio_client.presigned_upload_part_url.return_value = "http://minio:9000/part1"
    assert await presigned_upload_part_url("k/big.zip", "up-1", 1) == "http://minio:9000/part1"

    mock_minio_client.presigned_upload_part_url.side_effect = _buat_s3_error()
    with pytest.raises(MinioUnavailable):
        await presigned_upload_part_url("k/big.zip", "up-1", 1)

    # 5. Complete multipart (sukses & gagal)
    parts = [{"PartNumber": 1, "ETag": "etag1"}]
    await complete_multipart_upload("k/big.zip", "up-1", parts)
    mock_minio_client.complete_multipart_upload.assert_called_once()
    mock_minio_client.complete_multipart_upload.side_effect = _buat_s3_error()
    with pytest.raises(MinioUnavailable, match="Complete multipart gagal"):await complete_multipart_upload("k/big.zip", "up-1", parts)
    
    # 6. Abort multipart (sukses, S3Error ditangkap warning, & disabled)
    await abort_multipart_upload("k/big.zip", "up-1")
    mock_minio_client.abort_multipart_upload.side_effect = _buat_s3_error()
    await abort_multipart_upload("k/big.zip", "up-1")
    monkeypatch.setattr(settings, "MINIO_ENABLED", False)
    with pytest.raises(MinioUnavailable):await create_multipart_upload("k/big.zip")
    with pytest.raises(MinioUnavailable):await presigned_upload_part_url("k/big.zip", "up-1", 1)
    with pytest.raises(MinioUnavailable):await complete_multipart_upload("k/big.zip", "up-1", parts)
    await abort_multipart_upload("k/big.zip", "up-1")