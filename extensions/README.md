# Arsip Pintar — Browser Extension

Chrome extension (Manifest V3) untuk **zero-click archiving** dokumen
akademik. Setiap file yang Anda unduh dari Chrome (PDF, gambar scan
KRS/KHS/Sertifikat/Transkrip) secara otomatis di-upload ke server Arsip
Pintar, dijalankan OCR + klasifikasi IndoBERT, dan disimpan rapi —
tanpa klik tambahan.

> **Catatan**: file yang AI klasifikasikan sebagai non-akademik **diabaikan
> secara diam-diam** (PRD F-UPL-02: silent ignore). Anda tidak akan
> terganggu oleh unduhan film, musik, atau gambar random.

## Arsitektur Singkat

```
┌─────────────┐   download event    ┌──────────────────────┐
│   Chrome    │ ──────────────────► │  background.js (SW)  │
│  download   │                     │  - filter MIME/ext   │
│   engine    │                     │  - skip > 10 MB      │
└─────────────┘                     │  - fetch → Blob      │
                                    └──────────┬───────────┘
                                               │ FormData POST
                                               ▼
                                    ┌──────────────────────┐
                                    │  POST /api/dokumen/  │
                                    │  extension-upload    │
                                    │  (Bearer <API_KEY>)  │
                                    └──────────┬───────────┘
                                               │
                                               ▼
                                    ┌──────────────────────┐
                                    │  RAM-First Engine    │
                                    │  1. Hold in RAM      │
                                    │  2. OCR Tesseract     │
                                    │  3. IndoBERT classify │
                                    │  4. Reject or store   │
                                    └──────────────────────┘
```

Lihat `catatan.md` di root repo untuk PRD lengkap.

## Struktur Direktori

```
extensions/
├── manifest.json           # Manifest V3 declaration
├── background.js           # Service worker — download listener
├── README.md               # File ini
├── src/
│   ├── config.js           # Konstanta: URL, MIME whitelist, storage keys
│   ├── api.js              # fetch wrapper untuk backend
│   └── storage.js          # chrome.storage helpers + stats
├── popup/
│   ├── popup.html          # Status + recent uploads
│   ├── popup.css
│   └── popup.js
├── options/
│   ├── options.html        # Halaman settings (API key, backend URL)
│   ├── options.css
│   └── options.js
└── icons/
    ├── icon-16.png
    ├── icon-48.png
    └── icon-128.png
```

## Cara Install (Development)

1. **Build/Siapkan API Key**:
   - Login ke web Arsip Pintar (https://arsippintar.sinflab.my.id).
   - Buka menu **API Key** → klik **Generate Key**.
   - **Copy** key yang muncul (prefix `apk_`). Key ini hanya ditampilkan
     sekali.

2. **Load extension ke Chrome**:
   - Buka `chrome://extensions/`.
   - Aktifkan **Developer mode** (toggle kanan atas).
   - Klik **Load unpacked** → arahkan ke folder `extensions/` ini.

3. **Konfigurasi**:
   - Klik ikon Arsip Pintar di toolbar → klik **Settings** di footer.
   - Tempel API Key.
   - (Opsional) Ganti Backend URL jika Anda menjalankan server lokal
     (mis. `http://localhost:7000`).
   - Klik **Tes Koneksi** untuk verifikasi.

4. **Selesai**. Download PDF/gambar dari mana saja — extension otomatis
   memproses di background.

## Konfigurasi Default

| Item             | Nilai                                            |
| ---------------- | ------------------------------------------------ |
| Backend URL      | `https://arsippintar.sinflab.my.id`                |
| API endpoint     | `POST /api/dokumen/extension-upload`             |
| Max file size    | 10 MB (sesuai PRD NFR-01)                        |
| MIME diterima    | `application/pdf`, `image/*`                     |
| Ekstensi diterima| `.pdf`, `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.bmp`, `.tiff` |

## Perilaku Privasi

- **API key disimpan lokal** di `chrome.storage.local` (tidak sync ke
  Google account).
- **File tidak pernah ditulis ke disk** oleh extension — di-fetch via
  HTTP, di-bungkus sebagai `Blob`, langsung di-upload, lalu di-GC.
- Extension **tidak membaca** halaman web yang Anda buka — hanya
 监听 `chrome.downloads` API.
- **Request header**: hanya `Authorization: Bearer <API_KEY>`. Tidak ada
  tracking/telemetry.

## Pengembangan Lanjutan

### File-file yang perlu diedit saat fitur berubah

| Ingin mengubah…              | Edit file                                 |
| ---------------------------- | ----------------------------------------- |
| Tambah tipe file diterima    | `src/config.js` → `ALLOWED_MIME_PREFIXES` |
| Ganti backend default        | `src/config.js` → `DEFAULT_BACKEND_BASE_URL` |
| Ubah notifikasi              | `background.js` → `notify()`             |
| Ubah layout popup            | `popup/popup.html` + `popup.css`          |
| Tambah kolom di statistik    | `src/storage.js` + `background.js`        |

### Testing manual

```bash
# 1. Build backend lokal (lihat backend/README.md).
# 2. Set Backend URL di extension ke http://localhost:7000.
# 3. Download file PDF dari halaman mana saja → cek:
#    - chrome://extensions → Service Worker console (untuk log upload)
#    - chrome://extensions → klik "service worker" link → console
#    - Backend log FastAPI
#    - MinIO bucket untuk file tersimpan
```

### Catatan Manifest V3

- Service worker **tidak persisten** — bisa di-kill Chrome saat idle.
  State yang perlu persisten harus di `chrome.storage` (sudah kami
  lakukan).
- `host_permissions` menggunakan `<all_urls>` karena extension harus
  bisa fetch file dari domain mana saja (siakad, student portal, dll).
  Audit security implications sebelum produksi.

## Lisensi

Internal — IS Capstone 2026.
