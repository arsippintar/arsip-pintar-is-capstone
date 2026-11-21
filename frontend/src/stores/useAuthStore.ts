/**
 * useAuthStore — auth state FE, BERSIH dari token.
 *
 * Backend SINF tidak menyetel HttpOnly cookie. Setelah login, FE menyalin
 * access_token & refresh_token ke FE-managed cookie (lihat client.ts dan
 * api.service.ts). Store ini mengelola:
 *
 *  - `user`           : AuthUser akun yang sedang aktif (untuk UI).
 *  - `savedAccounts`  : daftar akun yang pernah login di browser ini
 *                       (untuk dropdown "Ganti Akun Terdaftar"). Disimpan
 *                       ke localStorage agar persisten.
 *  - `active_account_id` (cookie): penanda akun aktif untuk sinkronisasi
 *                       lintas tab. FE-managed, NON-HttpOnly.
 *
 * Token sendiri (arsip_at, arsip_rt) juga di FE-managed cookie
 * (NON-HttpOnly). Untuk produksi, idealnya backend menyetel HttpOnly
 * cookie — sampai itu tersedia, trade-off-nya: XSS bisa membaca token.
 *
 * ## Multi-account switching
 *
 * Backend belum menyediakan endpoint switch-account. Untuk sementara,
 * fitur "Ganti Akun Terdaftar" mengarahkan user ke /login?switchTo=...
 * (lihat Sidebar). switchActiveAccount hanya menulis ulang cookie
 * active_account_id untuk konsistensi UI.
 */

import { useCallback, useEffect, useState } from "react"
import type { AuthUser } from "@/api/endpoints/api.service"
import { authBroadcaster } from "@/stores/authBroadcaster"
import { AUTH_COOKIE, clearCookie } from "@/lib/cookies"

const USER_KEY = "arsip_current_user"
const SAVED_KEY = "arsip_saved_accounts"
export const ACTIVE_ACCOUNT_COOKIE = AUTH_COOKIE.activeAccount

function loadJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

function persistJson(key: string, value: unknown) {
  if (value === null || value === undefined) {
    localStorage.removeItem(key)
    return
  }
  localStorage.setItem(key, JSON.stringify(value))
}

function loadUserFromStorage(): AuthUser | null {
  return loadJson<AuthUser>(USER_KEY)
}

function loadSavedAccounts(): AuthUser[] {
  const raw = loadJson<AuthUser[]>(SAVED_KEY)
  return Array.isArray(raw) ? raw : []
}

// Cookie name hanya boleh mengandung alfanumerik, dash, underscore —
// sanitize untuk mencegah injection via localStorage yang compromised.
function sanitizeAccountID(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, "")
}

function setActiveAccountCookie(accountID: string): void {
  if (typeof document === "undefined") return
  const safe = sanitizeAccountID(accountID)
  if (!safe) return
  // 7 hari = sama dengan refresh lifetime backend.
  const maxAge = 7 * 24 * 60 * 60
  document.cookie = `${ACTIVE_ACCOUNT_COOKIE}=${safe}; Path=/; Max-Age=${maxAge}; SameSite=Lax`
}

function clearActiveAccountCookie(): void {
  if (typeof document === "undefined") return
  document.cookie = `${ACTIVE_ACCOUNT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`
}

export function useAuthStore() {
  const [user, setUser] = useState<AuthUser | null>(() => loadUserFromStorage())
  const [savedAccounts, setSavedAccounts] = useState<AuthUser[]>(() => loadSavedAccounts())

  useEffect(() => {
    persistJson(USER_KEY, user)
  }, [user])

  useEffect(() => {
    persistJson(SAVED_KEY, savedAccounts)
  }, [savedAccounts])

  // Set akun aktif + otomatis masuk ke daftar saved (dedup by id, paling baru di depan).
  const setCurrentUser = useCallback((u: AuthUser) => {
    setUser(u)
    setSavedAccounts((prev) => {
      const without = prev.filter((a) => a.id !== u.id)
      return [u, ...without]
    })
    setActiveAccountCookie(u.id)
    authBroadcaster.publish({ type: "login", userId: u.id, ts: Date.now() })
  }, [])

  const removeSavedAccount = useCallback((id: string) => {
    setSavedAccounts((prev) => prev.filter((a) => a.id !== id))
    if (user?.id === id) {
      setUser(null)
      clearActiveAccountCookie()
    }
  }, [user?.id])

  const updateUser = useCallback((u: AuthUser) => {
    setUser(u)
    setSavedAccounts((prev) => prev.map((a) => (a.id === u.id ? u : a)))
    authBroadcaster.publish({ type: "switchAccount", userId: u.id, ts: Date.now() })
  }, [])

  /**
   * Dipakai saat logout — HANYA hapus akun aktif dari state, JANGAN hapus
   * savedAccounts (supaya user bisa switch balik tanpa registrasi).
   * Juga bersihkan token cookies (FE-managed) supaya interceptor tidak
   * mencoba refresh yang sudah tidak ada.
   */
  const clear = useCallback((shouldBroadcast = true) => {
    setUser(null)
    clearActiveAccountCookie()
    clearCookie(AUTH_COOKIE.accessToken)
    clearCookie(AUTH_COOKIE.refreshToken)
    if (shouldBroadcast) {
      authBroadcaster.publish({ type: "logout", ts: Date.now() })
    }
  }, [])

  const switchActiveAccount = useCallback((accountID: string) => {
    setActiveAccountCookie(accountID)
  }, [])

  return {
    user,
    savedAccounts,
    isAuthenticated: !!user,
    setCurrentUser,
    removeSavedAccount,
    clear,
    updateUser,
    switchActiveAccount,
  }
}
