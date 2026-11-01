import { useState } from "react"
import { useNavigate, useSearchParams, Link } from "react-router-dom"
import { CheckCircle2, KeyRound, Mail } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export default function ActivatePage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const [email, setEmail] = useState(searchParams.get("email") || "")
  const [otp, setOtp] = useState("")
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    setLoading(true)

    try {
      const res = await fetch("/api/auth/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), otp: otp.trim() }),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.detail || "Gagal mengaktifkan akun")
      }

      setSuccess(true)
      setTimeout(() => navigate("/login"), 2500)
    } catch (err: any) {
      setErrorMsg(err.message || "Terjadi kesalahan")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4 bg-muted/20">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <KeyRound className="h-6 w-6" />
          </div>
          <CardTitle className="text-xl">Aktivasi Akun</CardTitle>
          <CardDescription>
            Masukkan kode verifikasi 6 digit yang dikirimkan ke email Anda.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {success ? (
            <div className="rounded-md bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 p-4 text-center space-y-2">
              <CheckCircle2 className="h-8 w-8 text-emerald-600 dark:text-emerald-400 mx-auto" />
              <p className="text-sm font-medium text-emerald-800 dark:text-emerald-200">
                Akun berhasil diaktifkan!
              </p>
              <p className="text-xs text-muted-foreground">Mengalihkan ke halaman login...</p>
            </div>
          ) : (
            <form onSubmit={handleActivate} className="space-y-4">
              {errorMsg && (
                <div className="rounded-md bg-destructive/10 border border-destructive/20 p-3 text-xs text-destructive">
                  {errorMsg}
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="email"
                    type="email"
                    placeholder="nama@kampus.ac.id"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="pl-9"
                    required
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="otp">Kode OTP</Label>
                <Input
                  id="otp"
                  type="text"
                  maxLength={6}
                  placeholder="123456"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  className="text-center text-lg tracking-widest font-mono"
                  required
                />
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? "Memverifikasi..." : "Aktivasi Akun"}
              </Button>
            </form>
          )}
        </CardContent>
        <CardFooter className="justify-center border-t py-4 text-xs text-muted-foreground">
          Sudah aktif?{" "}
          <Link to="/login" className="ml-1 text-primary hover:underline font-medium">
            Masuk sekarang
          </Link>
        </CardFooter>
      </Card>
    </div>
  )
}