/**
 * @api/config
 *
 * Konfigurasi terpusat untuk endpoint backend Arsip Pintar IS.
 *
 * Backend FastAPI di /api:
 *  - Auth:      POST /api/auth/register, /api/auth/login, /api/auth/refresh,
 *               GET  /api/auth/me, POST /api/auth/api-keys (POST/GET/DELETE)
 *  - Dokumen:   /api/dokumen (GET/POST), /api/dokumen/upload (web),
 *               /api/dokumen/extension-upload, /api/dokumen/{id} (GET/PATCH/DELETE),
 *               /api/dokumen/{id}/download-url, /api/dokumen/{id}/raw,
 *               /api/dokumen/search/{by-name,by-metadata,fulltext}
 *  - Master:    /api/labels, /api/tags
 *  - Dashboard: /api/dashboard/categories, /api/dashboard/storage
 *
 * ── DEPLOY TANPA BFF ──────────────────────────────────────────────────
 * Frontend di-host sebagai static site (Vercel/Netlify/Cloudflare Pages).
 * Backend dipanggil langsung dari browser pakai URL absolut — TIDAK
 * melalui proxy/BFF. Yang perlu dijamin:
 *
 *   1. Set VITE_ARSIP_API_URL saat build ke URL publik backend
 *      (mis. "https://api.arsippintar.sinflab.my.id").
 *   2. Backend FastAPI harus whitelist origin frontend di CORS_ORIGINS
 *      (lihat app/core/config.py di backend). allow_credentials=True
 *      dan allow_origins=["*"] TIDAK kompatibel — pakai daftar origin
 *      eksplisit saat FE & BE beda host.
 *   3. Auth pakai Authorization: Bearer header (lihat api/client.ts),
 *      sehingga token TIDAK harus dikirim sebagai cookie ke backend.
 *      Refresh token dikirim via body di POST /auth/refresh — aman
 *      untuk cross-origin.
 *   4. Presigned URL MinIO harus pakai MINIO_PUBLIC_ENDPOINT yang
 *      bisa diakses dari browser (lihat backend .env).
 *
 * env (Vite):
 *  - VITE_ARSIP_API_URL      → origin backend, mis. http://localhost:7000
 *                               WAJIB di-set untuk production build.
 *                               Boleh berisi path, mis. "https://host/api".
 *  - VITE_ARSIP_API_PREFIX   → base path, default "/api"
 */

const envUrl = import.meta.env.VITE_ARSIP_API_URL?.trim()
const envPrefix = import.meta.env.VITE_ARSIP_API_PREFIX?.trim()

/** Prefix API — selalu diawali "/", tanpa trailing slash. Default "/api". */
function normalizePrefix(raw: string | undefined): string {
  const p = (raw ?? "").trim()
  if (!p) return "/api"
  const withSlash = p.startsWith("/") ? p : `/${p}`
  return withSlash.replace(/\/+$/, "") || "/api"
}

/** Buang trailing slash supaya join origin+prefix tidak menghasilkan "//". */
function normalizeOrigin(raw: string | undefined): string {
  return (raw ?? "").trim().replace(/\/+$/, "")
}

/**
 * Gabung origin + prefix tanpa menghasilkan prefix ganda.
 *
 * `VITE_ARSIP_API_URL` sering diisi dengan base URL yang SUDAH memuat
 * prefix — misalnya "https://host/api" (dipakai FE yang di-host di
 * belakang reverse proxy) atau "/api" (image Docker, FE dan BE satu
 * origin). Kalau prefix tetap ditambahkan, hasilnya "/api/api" dan
 * semua request kena 404.
 *
 * Jadi: kalau base URL sudah berakhir dengan prefix, prefix itu
 * dihitung sekali saja.
 */
function joinOriginPrefix(base: string, prefix: string): string {
  if (!base) return prefix
  const lowerBase = base.toLowerCase()
  const lowerPrefix = prefix.toLowerCase()
  if (lowerPrefix !== "/" && lowerBase.endsWith(lowerPrefix)) {
    const stripped = base.slice(0, base.length - prefix.length).replace(/\/+$/, "")
    return `${stripped}${prefix}`
  }
  return `${base}${prefix}`
}

const DEFAULT_PREFIX = normalizePrefix(envPrefix)

// Base URL dari env. Kosong = pakai path relatif, FE dan BE satu origin
// (nginx di container FE yang mem-proxy /api ke backend).
const CONFIGURED_BASE = normalizeOrigin(envUrl)

// Base URL akhir — sudah dipastikan tidak ada prefix ganda.
const RESOLVED_BASE_URL = joinOriginPrefix(CONFIGURED_BASE, DEFAULT_PREFIX)

// Origin absolut (tanpa path) — "" kalau base URL relatif (path).
const ABSOLUTE_ORIGIN = (() => {
  if (!CONFIGURED_BASE || CONFIGURED_BASE.startsWith("/")) return ""
  try {
    return new URL(CONFIGURED_BASE).origin
  } catch {
    return CONFIGURED_BASE
  }
})()

// Base URL relatif → axios pakai path relatif, request diproxy oleh
// reverse proxy yang sama (nginx di container FE / Vite dev server).
// Base URL absolut → axios pakai URL penuh (FE & BE beda origin).
let DEFAULT_ORIGIN = ABSOLUTE_ORIGIN

if (import.meta.env.PROD && !CONFIGURED_BASE) {
  console.warn(
    "[arsip-pintar] VITE_ARSIP_API_URL kosong → memakai path relatif " +
      `("${RESOLVED_BASE_URL}"). Ini benar kalau FE & BE di-proxy ` +
      "lewat satu origin (mis. nginx di container FE). Kalau FE di-host " +
      'sendiri (Vercel/Netlify), set VITE_ARSIP_API_URL ke URL publik backend.',
  )
}

export const BACKEND_CONFIG = {
  MAIN_API: {
    // Pakai API_BASE_URL untuk base URL request — sudah aman dari prefix
    // ganda. `${origin}${prefix}` TIDAK boleh dipakai karena bisa
    // menghasilkan "/api/api" kalau base URL env sudah memuat prefix.
    origin: DEFAULT_ORIGIN,
    prefix: DEFAULT_PREFIX,
    timeout: 30_000,
  },
  paths: {
    auth: {
      me: "/auth/me",
      register: "/auth/register",
      login: "/auth/login",
      refresh: "/auth/refresh",
      apiKeys: "/auth/api-keys",
      apiKeyItem: (id: number | string) => `/auth/api-keys/${id}`,
      changePassword: "/auth/change-password",
      // SSO (OIDC Authorization Code + PKCE).
      // `ssoStart` dipakai sebagai top-level navigation (window.location),
      // bukan XHR, supaya cookie state bisa dibuat tanpa masalah CORS.
      ssoStatus: "/auth/sso/status",
      ssoStart: "/auth/sso/start",
      ssoCallback: "/auth/sso/callback",
      ssoExchange: "/auth/sso/exchange",
    },
    // Google Drive (OAuth2 per-user). `googleConnect` dipakai sebagai
    // top-level navigation (window.location) ke halaman consent Google.
    google: {
      status: "/auth/google/status",
      authorize: "/auth/google/authorize",
      connectTicket: "/auth/google/connect-ticket",
      connect: "/auth/google/connect",
      disconnect: "/auth/google/disconnect",
      sync: "/auth/google/sync",
    },
    labels: "/labels",
    tags: "/tags",
    dokumen: {
      list: "/dokumen",
      upload: "/dokumen/upload",
      extensionUpload: "/dokumen/extension-upload",
      item: (id: string) => `/dokumen/${id}`,
      // Antrian dokumen PERLU_TINJAUAN — di halaman Upload.
      perluTinjauan: "/dokumen/perlu-tinjauan",
      // PATCH konfirmasi label final dari antrian PERLU_TINJAUAN.
      konfirmasiLabel: (id: string) => `/dokumen/${id}/konfirmasi-label`,
      downloadUrl: (id: string) => `/dokumen/${id}/download-url`,
      raw: (id: string) => `/dokumen/${id}/raw`,
      searchByName: "/dokumen/search/by-name",
      searchByMetadata: "/dokumen/search/by-metadata",
      searchFulltext: "/dokumen/search/fulltext",
    },
    dashboard: {
      categories: "/dashboard/categories",
      storage: "/dashboard/storage",
    },
    // Klasifikasi custom per-user (mode model sistem vs OCR+keyword).
    klasifikasi: {
      settings: "/klasifikasi/settings",
      kategori: "/klasifikasi/kategori",
      kategoriItem: (id: string) => `/klasifikasi/kategori/${id}`,
      tes: "/klasifikasi/tes",
      rincian: (dokumenId: string) => `/klasifikasi/rincian/${dokumenId}`,
    },
    admin: {
      // Storage monitor
      storageOverview: "/admin/storage/overview",
      storageUsers: "/admin/storage/users",
      storageStatusDistribution: "/admin/storage/status-distribution",
      // User management
      users: "/admin/users",
      userDetail: (id: string) => `/admin/users/${id}`,
      userQuota: (id: string) => `/admin/users/${id}/quota`,
      userResetUsage: (id: string) => `/admin/users/${id}/reset-usage`,
      userResetPassword: (id: string) => `/admin/users/${id}/reset-password`,
      userActive: (id: string) => `/admin/users/${id}/active`,
      userApiKeys: (id: string) => `/admin/users/${id}/api-keys`,
      // API key admin
      apiKeys: "/admin/api-keys",
      apiKeysBulk: "/admin/api-keys/bulk",
      apiKeyItem: (id: number | string) => `/admin/api-keys/${id}`,
      // Model files
      modelsStatus: "/admin/models/status",
      modelsUpload: "/admin/models/onnx",
      // Konfigurasi SSO (env baseline + override file JSON)
      ssoConfig: "/admin/sso/config",
      // Konfigurasi Google Drive (env baseline + override file JSON)
      gdriveConfig: "/admin/gdrive/config",
    },
  },
} as const

export type BackendConfig = typeof BACKEND_CONFIG

/** Base URL axios — origin + prefix, tanpa prefix ganda. */
export const API_BASE_URL = RESOLVED_BASE_URL

/** True kalau baseURL menunjuk ke origin yang berbeda dari host FE. */
export const IS_CROSS_ORIGIN =
  typeof window !== "undefined" &&
  DEFAULT_ORIGIN.length > 0 &&
  (() => {
    try {
      return new URL(API_BASE_URL).origin !== window.location.origin
    } catch {
      return false
    }
  })()
