/**
 * Konstanta & default configuration untuk extension.
 *
 * Dipakai bersama oleh background, popup, dan options. Tidak boleh berisi
 * state runtime — semuanya harus bisa di-import ulang tanpa efek samping.
 */

// Domain backend sesuai PRD/PRD Modul 1: arsippintar.sinflab.my.id.
// Dev override ada di options page (user bisa ganti ke localhost).
export const DEFAULT_BACKEND_BASE_URL = "https://arsippintar.sinflab.my.id"

// Path prefix BE (lihat frontend/.env.production).
export const API_PREFIX = "/api"

// Endpoint khusus ekstensi (F-UPL-02). Backend return 200 + accepted=true
// saat file disimpan, atau accepted=false saat silent ignore.
export const EXTENSION_UPLOAD_PATH = `${API_PREFIX}/dokumen/extension-upload`

// Batas ukuran file. PRD NFR-01: file > 10 MB ditolak Nginx sebelum masuk
// ke RAM FastAPI untuk mencegah OOM. Extension skip lebih awal supaya
// tidak buang bandwidth untuk file yang pasti ditolak.
export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024

// MIME yang boleh di-archive otomatis. Di luar ini = file random (zip,
// installer, gambar profil, dll) yang hampir pasti bukan dokumen akademik.
//
// Backend tetap jadi hakim terakhir (IndoBERT akan reject yang non-akademik),
// tapi whitelist di sisi extension menghindari upload sia-sia.
//
// MIME eksplisit non-whitelist SELALU ditolak (lihat isAllowedFile).
// octet-stream/binary-octet-stream adalah kasus khusus: server sering
// kirim ini untuk PDF/gambar yang tidak punya Content-Type akurat, jadi
// kita biarkan ekstensi filename yang memutuskan.
export const ALLOWED_MIME_PREFIXES = [
  "application/pdf",
  "image/",
]

// MIME yang diperlakukan sebagai "tidak ada info" — biarkan ekstensi
// yang menentukan, jangan auto-reject.
export const MIME_FALLBACK_TO_EXTENSION = [
  "application/octet-stream",
  "binary/octet-stream",
  "",
  undefined,
  null,
]

// Ekstensi file yang boleh di-archive ketika Content-Type dari server
// tidak akurat (mis. server kirim application/octet-stream untuk PDF).
export const ALLOWED_EXTENSIONS = [
  ".pdf",
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".bmp",
  ".tiff",
]

// Pola URL yang selalu di-skip, walaupun MIME/ekstensi lolos:
// - chrome:// / about: / extension internal
// (blob: TIDAK di-skip: dipakai WhatsApp/Telegram Web, diambil via blob_bridge.js)
// - halaman login / tracker
// - asset statis (css/js/gambar icon kecil)
const SKIP_URL_PATTERNS = [
  /^chrome:/i,
  /^about:/i,
  /^moz-extension:/i,
  /^safari-extension:/i,
  /^javascript:/i,
  /^data:/i,
]

// Storage keys (chrome.storage.local). Selalu pakai prefix biar tidak
// tabrakan dengan data lain kalau extension di-load bareng extension lain.
export const STORAGE_KEYS = {
  apiKey: "ap.apiKey",
  backendBaseUrl: "ap.backendBaseUrl",
  autoArchive: "ap.autoArchive",
  showNotifications: "ap.showNotifications",
  recentUploads: "ap.recentUploads", // array {filename, status, ts, reason?}
  stats: "ap.stats", // { archivedCount, ignoredCount, failedCount, lastReset }
}

// Maksimum entri recent uploads yang disimpan lokal (untuk UI popup).
export const MAX_RECENT_UPLOADS = 30

/**
 * Tentukan apakah URL download harus di-skip tanpa dilihat isinya.
 * Dipakai sebelum fetch supaya tidak buang request.
 */
export function shouldSkipUrl(rawUrl, backendBaseUrl = DEFAULT_BACKEND_BASE_URL, referrer = "") {
  if (!rawUrl) return true
  for (const re of SKIP_URL_PATTERNS) {
    if (re.test(rawUrl)) return true
  }

  let appOrigin = ""
  try {
    appOrigin = new URL(backendBaseUrl).origin
  } catch (_) {}

  // 1. Cek apakah referrer (halaman asal klik download, misal web Arsip Pintar atau MinIO)
  // berasal dari aplikasi kita sendiri.
  if (referrer && appOrigin) {
    try {
      if (new URL(referrer).origin === appOrigin) return true
    } catch (_) {}
  }

  // 2. Cek URL download langsung maupun blob:<origin>/...
  try {
    const cleanUrl = rawUrl.startsWith("blob:") ? rawUrl.slice("blob:".length) : rawUrl
    // Jika blob:null/... dan berasal dari tab aplikasi kita (atau tanpa origin jelas dari internal)
    if (rawUrl.startsWith("blob:null/")) {
      // Jika tidak ada referrer eksternal, atau referrer adalah appOrigin, skip
      if (!referrer || (appOrigin && referrer.startsWith(appOrigin))) return true
    }
    const downloadOrigin = new URL(cleanUrl).origin
    if (appOrigin && downloadOrigin === appOrigin) return true
  } catch (_) {}

  return false
}

/**
 * Tentukan apakah MIME type / ekstensi file termasuk whitelist.
 *
 * Aturan:
 *   - MIME eksplisit & di whitelist          → accept (return true)
 *   - MIME eksplisit & BUKAN di whitelist    → reject (return false)
 *   - MIME kosong / octet-stream / no-info    → cek ekstensi dari filename/URL
 *
 * Kasus kedua jarang, tapi terjadi: server kirim `application/zip` atau
 * `video/mp4` dengan nama file `krs.pdf` — kita pilih reject karena
 * itu benar-benar bukan dokumen (bukan cuma server yg pelit Content-Type).
 */
export function isAllowedFile({ mimeType, filename, url }) {
  const m = (mimeType || "").toLowerCase().trim()

  // 1. MIME eksplisit di whitelist → langsung accept.
  if (m && !MIME_FALLBACK_TO_EXTENSION.includes(m)) {
    for (const prefix of ALLOWED_MIME_PREFIXES) {
      if (m === prefix || m.startsWith(prefix)) return true
    }
    // MIME eksplisit tapi bukan whitelist (zip, video, audio, dll).
    return false
  }

  // 2. MIME kosong / octet-stream → cek ekstensi dari filename/URL.
  // Hapus query string dan fragment dulu supaya ".pdf?download=1" cocok.
  const source = (filename || url || "").toLowerCase().split("?")[0].split("#")[0]
  for (const ext of ALLOWED_EXTENSIONS) {
    if (source.endsWith(ext)) return true
  }

  return false
}