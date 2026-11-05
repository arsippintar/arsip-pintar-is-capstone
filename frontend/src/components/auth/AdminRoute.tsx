import { Navigate, Outlet, useLocation } from "react-router-dom"
import { useMe } from "@/api/hooks"
import { isAdminUser, hasAdminGate } from "@/lib/auth"
import { Spinner } from "@/components/Spinner"
import { Card, CardContent } from "@/components/ui/card"

/**
 * AdminRoute — gerbang halaman /admin/*. Mewarisi cek sesi dari
 * ``ProtectedRoute`` (parent route), jadi kita TIDAK cek ``/auth/me``
 * lagi — fokus hanya gate keanggotaan email admin.
 *
 * Alur:
 *  - Loading useMe → Spinner (sebenarnya parent sudah handle, tapi
 *    defensive di sini).
 *  - Tidak ada data user → redirect ke /login (parent route seharusnya
 *    sudah cegat, tapi fallback supaya tidak render Outlet kosong).
 *  - Email bukan admin → redirect ke /dashboard.
 *  - VITE_ADMIN_EMAILS kosong (gate belum diset) → tampil card 503
 *    dengan pesan, BUKAN redirect supaya admin tahu masalahnya.
 */
export default function AdminRoute() {
  const location = useLocation()
  const meQ = useMe()

  if (meQ.isLoading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Spinner size="md" label="Memeriksa sesi..." />
      </div>
    )
  }

  if (!meQ.data?.user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  if (!hasAdminGate()) {
    return (
      <div className="p-8 max-w-xl mx-auto">
        <Card>
          <CardContent className="pt-6 space-y-2">
            <h2 className="text-lg font-semibold">Admin gate belum dikonfigurasi</h2>
            <p className="text-sm text-muted-foreground">
              Frontend belum tahu email admin mana yang diizinkan. Set
              environment variable <code>VITE_ADMIN_EMAILS</code> saat build
              FE (lihat <code>.env.production</code>), dan pastikan nilainya
              sama dengan <code>ADMIN_EMAILS</code> di backend.
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (!isAdminUser(meQ.data.user)) {
    return <Navigate to="/dashboard" replace />
  }

  return <Outlet />
}
