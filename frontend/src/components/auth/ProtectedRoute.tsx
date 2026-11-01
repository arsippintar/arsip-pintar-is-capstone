import { Navigate, Outlet, useLocation } from "react-router-dom"
import { useMe } from "@/api/hooks"
import { Spinner } from "@/components/Spinner"

/**
 * ProtectedRoute — gerbang semua halaman ter-autentikasi.
 *
 * Status auth ditentukan dari query `/auth/me`: cookie onegate_at dikirim
 * otomatis oleh browser. Backend yang memutuskan apakah user valid.
 *
 * Alur:
 *  - Loading (sedang fetch /me ATAU lagi refresh token otomatis di
 *    interceptor) → tampilkan Spinner.
 *  - Error / tidak ada user → redirect ke /login dengan state `from`.
 *  - OK → render children.
 *
 * Catatan: kalau backend refresh berhasil (skenario access kadaluarsa +
 * masih ada refresh cookie), useMe akan return data baru dan user tetap
 * tinggal di halaman tanpa redirect.
 */
export default function ProtectedRoute() {
  const location = useLocation()
  const meQ = useMe()

  if (meQ.isLoading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Spinner size="md" label="Memeriksa sesi..." />
      </div>
    )
  }

  if (meQ.isError || !meQ.data?.user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  return <Outlet />
}
