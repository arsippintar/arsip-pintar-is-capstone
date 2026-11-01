/**
 * @lib/cookies
 *
 * Helper untuk FE-managed cookies. Backend SINF tidak menyetel HttpOnly
 * cookie — ia mengembalikan access/refresh token di body response. FE lalu
 * menyalin token ke FE-managed cookie dengan helper di sini.
 *
 * KEAMANAN: cookie ini NON-HttpOnly, sehingga bisa dibaca JS. Trade-off
 * yang diambil: konsistensi dengan desain FE yang sudah ada (yang
 * mengandalkan document.cookie untuk sync lintas tab) tanpa harus
 * mengubah backend. Untuk produksi, backend perlu menyetel HttpOnly
 * cookie sendiri.
 *
 * Format value di-encode dengan encodeURIComponent agar karakter khusus
 * (mis. JWT yang berisi '.', '_', '-') tidak pecah.
 */

const DEFAULTS = {
  path: "/",
  sameSite: "Lax" as const,
}

function safeName(name: string): string {
  // Tolak karakter yang bisa dipakai untuk injeksi nama cookie.
  return name.replace(/[^a-zA-Z0-9_-]/g, "")
}

export function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null
  const target = safeName(name)
  if (!target) return null
  const cookies = document.cookie ? document.cookie.split("; ") : []
  for (const c of cookies) {
    const eq = c.indexOf("=")
    const key = eq >= 0 ? c.slice(0, eq) : c
    if (key === target) {
      const raw = eq >= 0 ? c.slice(eq + 1) : ""
      try {
        return decodeURIComponent(raw)
      } catch {
        return raw
      }
    }
  }
  return null
}

export function writeCookie(
  name: string,
  value: string,
  options: { maxAgeSec?: number; path?: string; sameSite?: "Lax" | "Strict" | "None" } = {},
): void {
  if (typeof document === "undefined") return
  const safe = safeName(name)
  if (!safe) return
  const v = encodeURIComponent(value)
  const path = options.path ?? DEFAULTS.path
  const sameSite = options.sameSite ?? DEFAULTS.sameSite
  const maxAge = options.maxAgeSec ?? 7 * 24 * 60 * 60 // 7 hari default
  document.cookie = `${safe}=${v}; Path=${path}; Max-Age=${maxAge}; SameSite=${sameSite}`
}

export function clearCookie(name: string, path: string = "/"): void {
  if (typeof document === "undefined") return
  const safe = safeName(name)
  if (!safe) return
  document.cookie = `${safe}=; Path=${path}; Max-Age=0; SameSite=${DEFAULTS.sameSite}`
}

export const AUTH_COOKIE = {
  accessToken: "onegate_at",
  refreshToken: "onegate_rt",
  activeAccount: "active_account_id",
} as const
