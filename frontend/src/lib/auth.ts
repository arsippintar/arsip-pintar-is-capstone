/**
 * @lib/auth
 *
 * Cek apakah user adalah admin — gating client-side.
 *
 * Gate ADMIN_EMAILS dipasang via env Vite ``VITE_ADMIN_EMAILS``
 * (comma-separated). Daftar ini HARUS sama dengan ``ADMIN_EMAILS`` di
 * backend (.env) — kalau beda, FE bisa kelihatan "admin" tapi BE tetap
 * 403. Backend adalah otoritas akhir; gate FE hanya untuk UX (sembunyi
 * menu, redirect halaman).
 */

const ADMIN_EMAILS_RAW = (import.meta.env.VITE_ADMIN_EMAILS as string | undefined) ?? ""

export const ADMIN_EMAILS_LIST: readonly string[] = ADMIN_EMAILS_RAW
  .split(",")
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean)

/** True kalau env var VITE_ADMIN_EMAILS berisi ≥1 email. */
export function hasAdminGate(): boolean {
  return ADMIN_EMAILS_LIST.length > 0
}

/** Cek email mentah apakah termasuk admin. */
export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email || !hasAdminGate()) return false
  return ADMIN_EMAILS_LIST.includes(email.trim().toLowerCase())
}

/** Cek user object apakah admin. Bentuk user = AuthUser (lihat api.service). */
export function isAdminUser(
  user: { email?: string | null } | null | undefined,
): boolean {
  return isAdminEmail(user?.email)
}
