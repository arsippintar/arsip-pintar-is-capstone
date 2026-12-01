import { useEffect, useRef, useState } from "react"
import { useSearchParams, useNavigate } from "react-router-dom"
import { AxiosError } from "axios"
import { CheckCircle2, XCircle, MailCheck, ArrowRight, UserCircle } from "lucide-react"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/Spinner"
import { api } from "@/api/client" // sesuaikan jika nama/path client berbeda
import { useAuthStore } from "@/stores/useAuthStore"

type VerifyState = "loading" | "success" | "error"

export default function VerifyEmailChangePage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const token = searchParams.get("token")
  const [status, setStatus] = useState<VerifyState>("loading")
  const [message, setMessage] = useState<string>("")
  const [newEmail, setNewEmail] = useState<string>("")
  const calledRef = useRef(false)

  const { user } = useAuthStore()
  const isAuthenticated = Boolean(user)

  useEffect(() => {
    if (calledRef.current) return
    calledRef.current = true

    if (!token) {
      setStatus("error")
      setMessage("Token verifikasi tidak ditemukan pada tautan.")
      return
    }

    const verify = async () => {
      try {
        const res = await api.post<{ message: string; email: string }>(
          "/auth/verify-email-change",
          { token }
        )
        setNewEmail(res.data.email)
        setMessage(res.data.message || "Alamat email Anda berhasil diubah.")
        setStatus("success")
      } catch (err) {
        setStatus("error")
        if (err instanceof AxiosError) {
          const detail = (err.response?.data as { detail?: string })?.detail
          setMessage(detail || "Tautan verifikasi tidak valid atau sudah kedaluwarsa.")
        } else {
          setMessage("Terjadi kesalahan saat memverifikasi email.")
        }
      }
    }

    verify()
  }, [token])

  return (
    <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-zinc-950 p-4">
      <Card className="w-full max-w-md shadow-sm">
        <CardHeader className="text-center space-y-2 pb-4">
          {status === "loading" && (
            <>
              <div className="mx-auto h-12 w-12 rounded-full bg-primary/10 text-primary grid place-items-center">
                <MailCheck className="h-6 w-6 animate-pulse" />
              </div>
              <CardTitle className="text-lg">Memverifikasi Email Baru</CardTitle>
              <CardDescription>
                Mohon tunggu sebentar, kami sedang memproses konfirmasi email Anda...
              </CardDescription>
            </>
          )}

          {status === "success" && (
            <>
              <div className="mx-auto h-12 w-12 rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400 grid place-items-center">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <CardTitle className="text-lg">Email Berhasil Diubah</CardTitle>
              <CardDescription>{message}</CardDescription>
            </>
          )}

          {status === "error" && (
            <>
              <div className="mx-auto h-12 w-12 rounded-full bg-red-100 text-red-600 dark:bg-red-950/60 dark:text-red-400 grid place-items-center">
                <XCircle className="h-7 w-7" />
              </div>
              <CardTitle className="text-lg">Verifikasi Gagal</CardTitle>
              <CardDescription>{message}</CardDescription>
            </>
          )}
        </CardHeader>

        <CardContent className="text-center">
          {status === "loading" && (
            <div className="py-6 flex justify-center">
              <Spinner size="md" />
            </div>
          )}

          {status === "success" && newEmail && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/40 dark:bg-emerald-950/20 px-4 py-3 text-sm">
              <p className="text-xs text-muted-foreground mb-1">Email aktif saat ini:</p>
              <p className="font-semibold text-foreground">{newEmail}</p>
            </div>
          )}

          {status === "error" && (
            <div className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 px-4 py-3 text-xs text-muted-foreground">
              Jika tautan sudah kedaluwarsa, silakan masuk ke halaman Profil dan ajukan ulang perubahan email.
            </div>
          )}
        </CardContent>

        <CardFooter className="flex justify-center pt-2">
          {status === "success" && (
            <Button
              type="button"
              className="w-full gap-2"
              onClick={() => navigate(isAuthenticated ? "/profil" : "/login")}
            >
              {isAuthenticated ? "Kembali ke Profil" : "Masuk dengan Email Baru"}
              <ArrowRight className="h-4 w-4" />
            </Button>
          )}

          {status === "error" && (
            <Button
              type="button"
              variant="outline"
              className="w-full gap-2"
              onClick={() => navigate(isAuthenticated ? "/profil" : "/login")}
            >
              <UserCircle className="h-4 w-4" />
              {isAuthenticated ? "Kembali ke Profil" : "Ke Halaman Login"}
            </Button>
          )}
        </CardFooter>
      </Card>
    </div>
  )
}