/**
 * AuthSessionBridge — jembatan antara axios interceptor (yang mendeteksi sesi
 * expired) dengan React Query + auth store. Dipasang sekali di root App.
 *
 * Tanggung jawab saat session benar-benar expired (refresh gagal):
 *  - Bersihkan auth store (logout state lokal).
 *  - Invalidate cache TANPA menghapus entry yang sedang dalam proses fetch
 *    (qc.clear() akan me-reset useMe ke idle → React Query auto-fetch ulang
 *    → 401 lagi → loop). Kita invalidate saja.
 *  - Broadcast event logout ke tab lain.
 *  - Redirect ke /login.
 *
 * useAuthSync: dengarkan broadcast event dari tab lain (login/logout/
 * switchAccount) dan sinkronkan state lokal.
 */

import { useEffect } from "react"
import { useNavigate } from "react-router-dom"
import { useQueryClient } from "@tanstack/react-query"
import { setSessionExpiredHandler } from "@/api/client"
import { useAuthStore } from "@/stores/useAuthStore"
import { useAuthSync } from "@/hooks/useAuthSync"

export function AuthSessionBridge() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const { clear } = useAuthStore()

  // Daftarkan handler session-expired ke axios interceptor. Hanya sekali
  // (dependency kosong) — handler membaca state terkini via window untuk
  // menghindari re-registration yang bisa miss event.
useEffect(() => {
    setSessionExpiredHandler(() => {
      clear() // Hapus state auth lokal (Zustand, dsb)
      
      // 1. Batalkan semua request yang sedang in-flight agar tidak merespons error lanjutan
      qc.cancelQueries();
      
      // 2. CLEAR cache secara total. Jangan gunakan invalidateQueries saat sesi habis!
      qc.clear(); 

      if (typeof window !== "undefined") {
        const p = window.location.pathname
        const isPublic =
          p.startsWith("/login") ||
          p.startsWith("/register") ||
          p.startsWith("/reset-password")
          
        if (!isPublic) {
          const from = p + (window.location.search ?? "")
          // Redirect ke login
          navigate(
            `/login${from && from !== "/" ? `?from=${encodeURIComponent(from)}` : ""}`,
            { replace: true }
          )
        }
      }
    })
  }, [clear, qc, navigate])

  // Dengarkan event broadcast dari tab lain.
  useAuthSync()

  return null
}
