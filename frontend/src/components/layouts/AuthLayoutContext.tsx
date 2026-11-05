import { createContext, useContext, useEffect, useRef, type ReactNode } from "react"

interface AuthLayoutMeta {
  title: string
  description: ReactNode
}

interface AuthLayoutContextValue {
  meta: AuthLayoutMeta
  setMeta: (meta: AuthLayoutMeta) => void
}

const AuthLayoutContext = createContext<AuthLayoutContextValue | null>(null)

export function AuthLayoutMetaProvider({
  value,
  children,
}: {
  value: AuthLayoutContextValue
  children: ReactNode
}) {
  return <AuthLayoutContext.Provider value={value}>{children}</AuthLayoutContext.Provider>
}

export function useAuthLayoutContext() {
  const ctx = useContext(AuthLayoutContext)
  if (!ctx) {
    throw new Error("useAuthLayoutContext harus dipakai di dalam <AuthLayoutRoute />")
  }
  return ctx
}

/**
 * Dipanggil di dalam tiap halaman (Login/Register/ResetPassword) untuk
 * memberi tahu AuthLayout judul & deskripsi yang harus ditampilkan.
 * Karena AuthLayout tidak pernah unmount saat pindah rute, galeri gambar
 * dan marquee logo tetap berjalan mulus tanpa reset.
 */
export function useAuthLayoutMeta(title: string, description: ReactNode) {
  const { setMeta } = useAuthLayoutContext()
  // Ref agar setMeta tidak perlu masuk dependency array (identitasnya stabil,
  // tapi ini jaga-jaga bila suatu saat provider berubah implementasi).
  const setMetaRef = useRef(setMeta)
  setMetaRef.current = setMeta

  useEffect(() => {
    setMetaRef.current({ title, description })
  }, [title, description])
}