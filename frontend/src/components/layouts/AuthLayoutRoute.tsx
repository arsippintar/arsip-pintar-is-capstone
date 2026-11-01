import { useState } from "react"
import { Outlet } from "react-router-dom"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import AuthGallery, { type AuthGallerySlide } from "@/components/layouts/AuthGallery"
import MouseDotGrid from "@/components/layouts/MouseDotGrid"
import LogoMarquee from "@/components/layouts/LogoMarquee"
import { AuthLayoutMetaProvider } from "@/components/layouts/AuthLayoutContext"
import { KeyRound, MailQuestion } from "lucide-react"
import { Link} from "react-router-dom"

interface AuthLayoutRouteProps {
  /**
   * Slide galeri untuk sisi kiri (desktop). Boleh diisi path gambar lokal
   * (mis. "/images/gallery-1.jpg") maupun URL dari internet. Jika tidak
   * diisi, dipakai daftar default di bawah.
   */
  gallerySlides?: AuthGallerySlide[]
}

const defaultGallerySlides: AuthGallerySlide[] = [
  {
    src: "https://azizlab.my.id/public/walpaper/simetris.jpg",
    alt: ".",
    caption: ".",
  },
  {
    src: "https://azizlab.my.id/public/walpaper/bunga.jpg",
    alt: ".",
    caption: ".",
  },
  {
    src: "https://azizlab.my.id/public/walpaper/awan.jpg",
    alt: ".",
    caption: ".",
  },
  {
    src: "https://azizlab.my.id/public/walpaper/simetris.jpg",
    alt: ".",
    caption: ".",
  },
  {
    src: "https://azizlab.my.id/public/walpaper/bunga.jpg",
    alt: ".",
    caption: ".",
  },
  {
    src: "https://azizlab.my.id/public/walpaper/awan.jpg",
    alt: ".",
    caption: ".",
  },
  {
    src: "https://azizlab.my.id/public/walpaper/simetris.jpg",
    alt: ".",
    caption: ".",
  },
    {
    src: "https://azizlab.my.id/public/walpaper/bunga.jpg",
    alt: ".",
    caption: ".",
  },
    {
    src: "https://azizlab.my.id/public/walpaper/awan.jpg",
    alt: ".",
    caption: ".",
  },
]

/**
 * Layout rute untuk halaman auth (login, register, reset-password).
 *
 * PENTING: komponen ini dipasang SEKALI sebagai elemen layout di react-router
 * (lihat contoh routes di bawah), lalu tiap halaman auth dirender lewat
 * <Outlet /> di dalamnya. Karena AuthLayoutRoute tidak pernah unmount saat
 * berpindah antar /login, /register, /reset-password, state internal
 * AuthGallery (slide aktif) dan animasi LogoMarquee tetap berjalan mulus
 * tanpa reset/loncat.
 *
 * Contoh pemasangan di router:
 *
 *   <Route element={<AuthLayoutRoute />}>
 *     <Route path="/login" element={<LoginPage />} />
 *     <Route path="/register" element={<RegisterPage />} />
 *     <Route path="/reset-password" element={<ResetPasswordPage />} />
 *   </Route>
 *
 * Tiap halaman lalu memanggil hook `useAuthLayoutMeta(title, description)`
 * di baris paling atas komponennya (menggantikan pembungkusan manual
 * <AuthLayout title=... description=...>...</AuthLayout>).
 */
export default function AuthLayoutRoute({ gallerySlides }: AuthLayoutRouteProps) {
  const slides = gallerySlides && gallerySlides.length > 0 ? gallerySlides : defaultGallerySlides
  const [meta, setMeta] = useState({ title: "", description: "" as React.ReactNode })

  return (
    <AuthLayoutMetaProvider value={{ meta, setMeta }}>
      <div className="flex min-h-screen bg-gray-50 dark:bg-zinc-950">
        {/* Kiri: galeri gambar interaktif — hanya tampil di desktop (md ke atas).
            Tetap ter-mount lintas halaman sehingga slide & transisinya tidak reset. */}
        <div className="relative hidden w-1/2 md:block lg:w-3/5">
          <AuthGallery slides={slides} />
        </div>

        {/* Kanan: form, dengan titik-titik dekoratif yang mengikuti pointer */}
        <div className="relative flex w-full flex-col items-center justify-center overflow-hidden p-4 md:w-1/2 lg:w-2/5">
          <MouseDotGrid />
          <div className="relative z-10 flex w-full flex-1 items-center justify-center">
            <Card className="w-full max-w-sm">
              <CardHeader className="space-y-1">
                <CardTitle className="text-2xl font-bold">{meta.title}</CardTitle>
                <CardDescription>{meta.description}</CardDescription>
              </CardHeader>
              <CardContent>
                {/* Halaman login/register/reset-password dirender di sini */}
                <Outlet />
                <div className="mt-5 rounded-lg border border-border/60 bg-muted/30 px-4 py-3">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground text-center">
                    Butuh bantuan?
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <Link
                      to="/forgot-password"
                      className="group flex items-center justify-center gap-1.5 rounded-md border border-transparent bg-background px-2.5 py-2 text-xs text-foreground hover:border-border hover:bg-accent/40 transition-colors"
                    >
                      <KeyRound className="h-3.5 w-3.5 text-muted-foreground group-hover:text-blue-600 transition-colors" />
                      <span>Lupa Password</span>
                    </Link>
                    <Link
                      to="/activate"
                      className="group flex items-center justify-center gap-1.5 rounded-md border border-transparent bg-background px-2.5 py-2 text-xs text-foreground hover:border-border hover:bg-accent/40 transition-colors"
                    >
                      <MailQuestion className="h-3.5 w-3.5 text-muted-foreground group-hover:text-blue-600 transition-colors" />
                      <span>Aktivasi Akun</span>
                    </Link>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Banner statis: logo kampus nasional & internasional, berjalan looping.
              Tetap ter-mount lintas halaman sehingga animasinya tidak putus-putus. */}
          <div className="relative z-10 w-full max-w-sm pt-2">
            <p className="mb-2 text-center text-[11px] text-muted-foreground">
              Project : IS Capstone 2026
            </p>
            <LogoMarquee />
          </div>
        </div>
      </div>
    </AuthLayoutMetaProvider>
  )
}