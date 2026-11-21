/**
 * useAuthSync — dengarkan broadcast event dari tab lain dan sinkronkan state.
 *
 * Dipanggil sekali dari komponen root (mis. App). Setiap event dari tab lain:
 *   - logout           → paksa redirect ke /login, hapus state lokal.
 *   - login/switchAccount → invalidate query `auth/me` agar ProtectedRoute
 *                           refetch dan render halaman baru.
 *
 * Hook ini idempotent dan aman dipakai di komponen yang di-render multiple
 * kali — broadcaster menyimpan set listener sehingga cleanup otomatis.
 */

import { useEffect } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { authBroadcaster } from "@/stores/authBroadcaster"
import { qkAuth } from "@/api/hooks"
import { useAuthStore } from "@/stores/useAuthStore"

export function useAuthSync() {
  const qc = useQueryClient()
  const { clear } = useAuthStore()

  useEffect(() => {
    return authBroadcaster.subscribe((event) => {
      if (event.type === "logout") {
        // Tab lain sudah logout — kosongkan state auth lokal.
        // Cuma hapus cache auth (bukan qc.clear() yang wipe semua query
        // seperti faculties/labs yang global & aman di-share antar akun).
        clear(false)
        qc.removeQueries({ queryKey: qkAuth.me })
      } else if (event.type === "login" || event.type === "switchAccount") {
        // Tab lain baru saja login / ganti akun. invalidate useMe agar
        // ProtectedRoute refetch dan render Outlet.
        qc.invalidateQueries({ queryKey: qkAuth.me })
      }
      // Catatan: tidak ada window.location.reload() di sini. Sebelumnya
      // ada blok yang reload halaman kalau user di /login dan cookie
      // active_account_id hilang — tapi clear() + removeQueries(auth) +
      // navigasi natural dari ProtectedRoute sudah cukup untuk reset
      // state. Reload cuma membebani browser (kehilangan semua React
      // state + in-memory cache + scroll position + form input).
    })
  }, [qc, clear])
}
