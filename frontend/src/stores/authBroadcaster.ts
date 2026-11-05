/**
 * Sinkronisasi auth lintas tab.
 *
 * Tanpa sinkronisasi, jika user login di tab A lalu logout di tab B, tab A
 * masih menganggap dirinya authenticated sampai request berikutnya kena 401.
 * Begitu pula sebaliknya — tab B yang sudah di-logout tidak ikut terdampak
 * login dari tab A.
 *
 * Mekanisme: BroadcastChannel ("onegate-auth") untuk push event login/logout
 * ke tab lain secara langsung. Setiap tab yang menerima event akan:
 *   - logout  : hapus state lokal + redirect ke /login.
 *   - login   : invalidate query `auth/me` agar ProtectedRoute refetch.
 *
 * BroadcastChannel ada di semua browser modern (Chrome/Firefox/Edge/Safari
 * ≥ 15.4). Tidak ada fallback storage event — sebelumnya fallback itu
 * menulis synthetic "login" tanpa tahu event aslinya (logout/switch jadi
 * salah treat sebagai login), plus nembak 2× write + 1 listener per event.
 */

export type AuthBroadcastEvent =
  | { type: "logout"; ts: number }
  | { type: "login"; userId: string; ts: number }
  | { type: "switchAccount"; userId: string; ts: number }

const CHANNEL_NAME = "onegate-auth"
export const AUTH_VERSION_KEY = "onegate_auth_version"

type Listener = (event: AuthBroadcastEvent) => void

class AuthBroadcaster {
  private channel: BroadcastChannel | null = null
  private listeners = new Set<Listener>()

  constructor() {
    if (typeof window === "undefined") return
    if ("BroadcastChannel" in window) {
      this.channel = new BroadcastChannel(CHANNEL_NAME)
      this.channel.onmessage = (ev: MessageEvent<AuthBroadcastEvent>) => {
        this.listeners.forEach((l) => l(ev.data))
      }
    }
  }

  publish(event: AuthBroadcastEvent) {
    this.channel?.postMessage(event)
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
}

export const authBroadcaster = new AuthBroadcaster()
