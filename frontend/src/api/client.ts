/**
 * @api/client
 *
 * Axios instance + interceptor untuk:
 *  1. Auth Bearer (access_token dari FE-managed cookie).
 *  2. Auto-refresh saat access kadaluarsa (401 + ada refresh_token).
 *  3. Notifikasi sesi benar-benar expired lewat handler yang dipasang
 *     dari AuthSessionBridge (root App).
 *
 * Login/register TIDAK boleh kena refresh-otomatis (mereka sendiri boleh
 * return 401 tanpa dianggap expired). Itulah kenapa ada authApi terpisah
 * di authClient.ts.
 */

import axios, { type AxiosError, type AxiosInstance, type InternalAxiosRequestConfig } from "axios"
import { API_BASE_URL } from "./config"
import { AUTH_COOKIE, clearCookie, readCookie, writeCookie } from "@/lib/cookies"
import { apiService, type TokenResponse } from "./endpoints/api.service"

type SessionExpiredHandler = () => void

let sessionExpiredHandler: SessionExpiredHandler | null = null
let explicitLogout = false

export function setSessionExpiredHandler(handler: SessionExpiredHandler): void {
  sessionExpiredHandler = handler
}

export function markExplicitLogout(): void {
  explicitLogout = true
}

export function resetExplicitLogout(): void {
  explicitLogout = false
}

function triggerSessionExpired() {
  if (sessionExpiredHandler) sessionExpiredHandler()
}

let refreshingPromise: Promise<string | null> | null = null

function persistTokens(tokens: TokenResponse): void {
  writeCookie(AUTH_COOKIE.accessToken, tokens.access_token, {
    maxAgeSec: tokens.expires_in,
  })
  writeCookie(AUTH_COOKIE.refreshToken, tokens.refresh_token, {
    maxAgeSec: 7 * 24 * 60 * 60,
  })
}

async function doRefresh(): Promise<string | null> {
  const refreshToken = readCookie(AUTH_COOKIE.refreshToken)
  if (!refreshToken) return null
  try {
    const res = await apiService.refresh(refreshToken)
    if (res?.access_token) {
      persistTokens(res)
      return res.access_token
    }
    return null
  } catch {
    return null
  }
}

/** Instance utama: pakai Bearer, auto-refresh pada 401. */
export const api: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
  },
  timeout: 15_000,
})

api.interceptors.request.use((cfg: InternalAxiosRequestConfig) => {
  const token = readCookie(AUTH_COOKIE.accessToken)
  if (token) {
    cfg.headers.set("Authorization", `Bearer ${token}`)
  }
  return cfg
})

api.interceptors.response.use(
  (r) => r,
  async (error: AxiosError) => {
    const original = error.config as
      | (InternalAxiosRequestConfig & { _retry?: boolean })
      | undefined

    // 401 + belum retry + ada refresh token + bukan logout eksplisit
    if (
      error.response?.status === 401 &&
      original &&
      !original._retry &&
      !explicitLogout
    ) {
      const hasRefresh = !!readCookie(AUTH_COOKIE.refreshToken)
      if (!hasRefresh) {
        triggerSessionExpired()
        return Promise.reject(error)
      }

      original._retry = true
      // Serialisasi: banyak request 401 bersamaan cuma melakukan 1 refresh.
      if (!refreshingPromise) {
        refreshingPromise = doRefresh().finally(() => {
          refreshingPromise = null
        })
      }
      const newToken = await refreshingPromise
      if (newToken && original.headers) {
        original.headers.set("Authorization", `Bearer ${newToken}`)
        return api.request(original)
      }
      // Refresh gagal → sesi expired.
      clearCookie(AUTH_COOKIE.accessToken)
      clearCookie(AUTH_COOKIE.refreshToken)
      triggerSessionExpired()
    } else if (error.response?.status === 401 && explicitLogout) {
      // Logout eksplisit — diam, jangan trigger handler.
      clearCookie(AUTH_COOKIE.accessToken)
      clearCookie(AUTH_COOKIE.refreshToken)
    }

    return Promise.reject(error)
  },
)
