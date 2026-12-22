Ekstraksi Entitas Akademik Otomatis (Metadata Terstruktur)
Teks OCR yang sudah diekstrak bisa di-parse (pakai regex + rule sederhana) untuk menarik semester, IPK/IPS, SKS, nama kegiatan, atau tanggal terbit sertifikat dan menyimpannya di kolom JSONB. Dampaknya: penamaan file otomatis jadi lebih akurat, filter lebih dalam, dan bisa jadi bahan grafik progres akademik di dashboard.
Deteksi Duplikat Cerdas (SHA-256 + Fuzzy Text)
Simpan hash file asli sebelum kompresi untuk menolak duplikat identik secara instan, plus cek kemiripan teks OCR (misal via pg_trgm di PostgreSQL) untuk memberi peringatan jika dokumen yang sama diunggah ulang dalam versi scan/foto berbeda.
Share Link Berbatas Waktu & Berpassword
Manfaatkan presigned_get_url MinIO atau token JWT khusus untuk membuat tautan berbagi read-only (mis. valid 1 hari/7 hari, opsional password) saat user perlu mengirim berkas KRS/Transkrip/Sertifikat ke dosen, admin, atau rekruter tanpa membuka file dari Drive.
Ekspor Bundel Portofolio / Kelengkapan (ZIP + Manifest)
Pilih beberapa dokumen (misal semua sertifikat + transkrip terbaru), lalu backend menggabungkannya jadi satu file ZIP di RAM lengkap dengan daftar isi PDF/CSV—sangat kepakai untuk syarat beasiswa, yudisium, atau lamaran magang.
Soft-Delete / Trash Bin (30 Hari)
Saat ini DELETE /api/dokumen/{id} langsung hard-delete dari DB dan MinIO. Menambah fitur Tempat Sampah dengan auto-purge terjadwal (mirip pola gdrive_jobs retry yang sudah ada) membuat UX jauh lebih aman untuk dokumen akademik penting.
Audit Log & Riwayat Aktivitas User
Catat aksi sensitif (upload, perubahan label manual, sinkronisasi/putus Drive, buat/revoke API key, buat share link) agar user dan admin punya jejak transparan sekaligus siap untuk standar keamanan produksi.
Feedback Loop / Active Learning dari Koreksi Label
Setiap kali user mengonfirmasi label di antrean PERLU_TINJAUAN atau mengoreksi label salah, simpan pasangan (teks OCR, label benar) ke tabel khusus agar bisa diekspor jadi dataset fine-tuning IndoBERT generasi berikutnya.

Berikut rancangan implementasi **Opsi 3 (FastAPI + Nginx `X-Accel-Redirect`)** untuk Arsip Pintar agar URL dokumen bersih (`[https://arsippintar.sinflab.my.id/uploads/doc/](https://arsippintar.sinflab.my.id/uploads/doc/){doc_id}`), tetap privat, dan streaming ditangani penuh oleh Nginx tanpa membebani worker Python.

---

### Alur Kerja
1. User/browser mengakses `GET [https://arsippintar.sinflab.my.id/uploads/doc/](https://arsippintar.sinflab.my.id/uploads/doc/){doc_id}`.
2. Nginx meneruskan request tersebut ke FastAPI.
3. FastAPI memvalidasi auth (JWT/API key) dan kepemilikan dokumen, lalu **tidak** membaca file dari MinIO. FastAPI hanya mengembalikan response kosong dengan header `X-Accel-Redirect: /internal-minio/{bucket}/{object_key}` + `Content-Type` + `Content-Disposition`.
4. Nginx menangkap header tersebut, melakukan *internal subrequest* ke MinIO (`s3.sinflab.my.id`), dan mengalirkan file langsung ke browser user.

---

### 1. Backend FastAPI (`app/modules/dokumen/router.py`)
Tambahkan endpoint baru (bisa di router terpisah tanpa prefix `/api` supaya URL tepat di `/uploads/doc/{doc_id}`, atau dipetakan lewat Nginx):

```python
from urllib.parse import quote
from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.ext.asyncio import AsyncSession
import uuid

from app.common.dependencies import CurrentUser, get_current_user, get_db
from app.core.config import settings
from app.modules.dokumen import crud as repo

uploads_router = APIRouter()

@uploads_router.get("/uploads/doc/{doc_id}")
async def serve_dokumen_accel(
    doc_id: uuid.UUID,
    download: bool = False,
    current: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    doc = await repo.get_dokumen(db, doc_id, uuid.UUID(current.user_id))
    if not doc or doc.is_deleted or not doc.path_minio:
        raise HTTPException(status_code=404, detail="Dokumen tidak ditemukan")

    # Encode setiap segmen path agar spasi/kurung di nama file aman
    encoded_key = quote(doc.path_minio, safe="/")
    bucket = settings.MINIO_BUCKET  # mis. "bucket-arsip-mhs-sad-2226"

    disposition = "attachment" if download else "inline"
    filename = quote(doc.nama_file_sistem or doc.nama_file_asli or "dokumen")

    return Response(
        content=b"",
        media_type=doc.tipe_file or "application/octet-stream",
        headers={
            "X-Accel-Redirect": f"/internal-minio/{bucket}/{encoded_key}",
            "Content-Disposition": f"{disposition}; filename*=UTF-8''{filename}",
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, max-age=300",
        },
    )
```

Daftarkan di `app/main.py` tanpa prefix `/api`:
```python
from app.modules.dokumen.router import uploads_router
app.include_router(uploads_router)
```

---

### 2. Konfigurasi Nginx (`arsippintar.sinflab.my.id`)
Tambahkan dua blok `location` berikut di dalam `server { ... }` domain `arsippintar.sinflab.my.id`:

```nginx
# 1. Endpoint publik yang diteruskan ke FastAPI untuk cek auth
location /uploads/doc/ {
    proxy_pass http://127.0.0.1:7000; # sesuaikan host:port container backend
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}

# 2. Lokasi internal — hanya bisa dipanggil oleh X-Accel-Redirect dari backend
location /internal-minio/ {
    internal;

    # Hapus prefix "/internal-minio/" lalu teruskan ke MinIO
    rewrite ^/internal-minio/(.*)$ /$1 break;
    proxy_pass https://s3.sinflab.my.id; # atau endpoint MinIO internal (http://minio:9000)

    proxy_set_header Host s3.sinflab.my.id;
    proxy_set_header Connection "";
    proxy_http_version 1.1;

    # Penting: matikan buffering agar streaming file besar hemat RAM di Nginx
    proxy_buffering off;
    proxy_request_buffering off;
    proxy_intercept_errors on;

    # Jangan teruskan header auth user ke MinIO
    proxy_set_header Authorization "";
    proxy_set_header Cookie "";
}
```

> **Catatan keamanan & MinIO:**
> * Jika MinIO ada di **jaringan Docker/LAN yang sama**, lebih cepat mengarahkan `proxy_pass` ke alamat internal (`http://minio:9000`) daripada keluar ke `[https://s3.sinflab.my.id](https://s3.sinflab.my.id)`.
> * Karena `proxy_set_header Authorization "";` menghapus header auth user, pastikan Nginx/IP server ini diizinkan mengakses bucket (atau gunakan **bucket policy read-only khusus IP internal server** / `minio` private network). Jika bucket wajib tetap menggunakan S3 signature, buat `presigned_get_url` di FastAPI lalu set `X-Accel-Redirect` ke URL bertanda tangan tersebut.

---

### 3. Frontend (`DokumenListPage.tsx` / Preview)
Ubah cara membuka preview/download dari presigned URL MinIO ke URL baru:
* **Preview:** `[https://arsippintar.sinflab.my.id/uploads/doc/$](https://arsippintar.sinflab.my.id/uploads/doc/$){doc.id}`
* **Download:** `[https://arsippintar.sinflab.my.id/uploads/doc/$](https://arsippintar.sinflab.my.id/uploads/doc/$){doc.id}?download=true`

*(Catatan: jika tab baru dibuka lewat `window.open(...)`, browser tidak otomatis mengirim header `Authorization: Bearer <jwt>`. Untuk itu, simpan JWT di cookie `HttpOnly; SameSite=Lax`, atau gunakan token sekali-pakai via query param `?ticket=<short_lived_token>` seperti pola `connect-ticket` Google Drive yang sudah Anda pakai di Arsip Pintar[cite: 6].)*

---

### Langkah Pengujian Cepat
1. Reload Nginx: `sudo nginx -t && sudo systemctl reload nginx`.
2. Tes akses langsung ke `/internal-minio/...` dari browser — wajib diblokir dengan **404 Not Found**.
3. Tes akses `/uploads/doc/{doc_id}` tanpa token — wajib **401 Unauthorized**.
4. Tes akses `/uploads/doc/{doc_id}` dengan token valid — file tampil inline, URL bersih tanpa `X-Amz-*`, dan cek `curl -I` untuk memastikan `Content-Type` serta `Content-Disposition` sesuai.