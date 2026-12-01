import { useEffect, useState } from "react"
import { AxiosError } from "axios"
import { useForm } from "react-hook-form"
import { z } from "zod"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  Save,
  Lock,
  ShieldCheck,
  UserCircle,
  Mail,
  KeyRound,
  Check,
  GraduationCap,
} from "lucide-react"
import { PageHeader } from "@/components/PageHeader"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { Spinner } from "@/components/Spinner"
import { PasswordInput } from "@/components/auth/PasswordInput"
import { useMe, useUpdateProfile, useChangePassword } from "@/api/hooks"
import { useAuthStore } from "@/stores/useAuthStore"

// ── Skema form identitas (nama + email) ──────────────────────────────────
const identitySchema = z.object({
  nama: z
    .string()
    .min(2, "Nama minimal 2 karakter")
    .max(150, "Nama maksimal 150 karakter"),
  email: z
    .string()
    .email("Format email tidak valid")
    .max(255, "Email maksimal 255 karakter"),
  semester: z
    .string()
    .max(20, "Maksimal 20 karakter")
    .optional(),
})
type IdentityFormValues = z.infer<typeof identitySchema>

// ── Skema form ganti password ────────────────────────────────────────────
const passwordSchema = z
  .object({
    current_password: z.string().min(1, "Password lama wajib diisi"),
    new_password: z
      .string()
      .min(8, "Password baru minimal 8 karakter")
      .max(128, "Password baru maksimal 128 karakter"),
    confirm_password: z.string().min(8, "Konfirmasi password wajib diisi"),
  })
  .refine((d) => d.new_password === d.confirm_password, {
    message: "Konfirmasi password tidak cocok",
    path: ["confirm_password"],
  })
  .refine((d) => d.current_password !== d.new_password, {
    message: "Password baru tidak boleh sama dengan password lama",
    path: ["new_password"],
  })
type PasswordFormValues = z.infer<typeof passwordSchema>

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof AxiosError) {
    const body = err.response?.data as { detail?: string; message?: string } | undefined
    if (body?.detail) return body.detail
    if (body?.message) return body.message
  }
  if (err instanceof Error) return err.message
  return fallback
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—"
  const units = ["B", "KB", "MB", "GB", "TB"]
  let n = bytes
  let i = 0
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024
    i++
  }
  return `${n.toFixed(n < 10 && i > 0 ? 2 : 0)} ${units[i]}`
}

function initialsFromName(name: string): string {
  return (
    name
      ?.split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "?"
  )
}

export default function ProfilePage() {
  const meQ = useMe()
  const storeUser = useAuthStore().user
  const displayUser = meQ.data?.user ?? storeUser

  return (
    <div className="space-y-6">
      <PageHeader
        title="Profil"
        description="Kelola identitas akun dan keamanan aksesmu."
        icon={UserCircle}
      />

      <IdentityCard
        initialNama={displayUser?.nama ?? ""}
        initialEmail={displayUser?.email ?? ""}
        initialSemester={displayUser?.semester ?? ""}
        emailServer={displayUser?.email ?? ""}
        loading={meQ.isLoading}
      />

      <PasswordCard />

      <AccountSummaryCard
        email={displayUser?.email}
        isActive={displayUser?.is_active}
        createdAt={displayUser?.created_at}
        quota={displayUser?.kuota_penyimpanan_byte ?? 0}
        used={displayUser?.penyimpanan_terpakai_byte ?? 0}
        nama={displayUser?.nama ?? ""}
      />
    </div>
  )
}

// ── Kartu identitas (nama + email) ───────────────────────────────────────
function IdentityCard({
  initialNama,
  initialEmail,
  initialSemester,
  emailServer,
  loading,
}: {
  initialNama: string
  initialEmail: string
  initialSemester: string
  emailServer: string
  loading: boolean
}) {
  const updateMut = useUpdateProfile()
  const [serverError, setServerError] = useState<string | null>(null)
  const [savedOk, setSavedOk] = useState(false)
  const [verificationSentTo, setVerificationSentTo] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<IdentityFormValues>({
    resolver: zodResolver(identitySchema),
    defaultValues: { 
      nama: initialNama, 
      email: initialEmail,
      semester: initialSemester
     },
  })

  // Sinkronkan form saat data dari server tiba atau berubah.
  useEffect(() => {
    reset({ 
      nama: initialNama, 
      email: initialEmail,
      semester: initialSemester 
    })
  }, [initialNama, initialEmail, initialSemester, reset])

  // Clear banner status saat user mulai edit lagi.
  useEffect(() => {
    if (isDirty) {
      setSavedOk(false)
      setServerError(null)
      setVerificationSentTo(null)
    }
  }, [isDirty])

  const onSubmit = async (values: IdentityFormValues) => {
    setServerError(null)
    setSavedOk(false)
    setVerificationSentTo(null)

    const payload: { nama?: string; email?: string; semester?: string } = {}
    if (values.nama !== initialNama) payload.nama = values.nama
    if (values.email.toLowerCase() !== emailServer.toLowerCase()) {
      payload.email = values.email
    }
    if ((values.semester ?? "") !== (initialSemester ?? "")) {
      payload.semester = values.semester
    }

    if (Object.keys(payload).length === 0) {
      setSavedOk(true)
      return
    }

    try {
      const res = (await updateMut.mutateAsync(payload)) as {
        email_verification_sent?: boolean
        pending_email?: string | null
      }

      // Jika ada permintaan ubah email, tampilkan info magic link
      if (res?.email_verification_sent && res?.pending_email) {
        setVerificationSentTo(res.pending_email)
        // Kembalikan input email ke email aktif saat ini agar sinkron dengan server
        reset({
          nama: values.nama,
          email: emailServer,
          semester: values.semester,
        })
      }

      // Banner hijau hanya muncul jika nama atau semester ikut diubah
      if (payload.nama !== undefined || payload.semester !== undefined) {
        setSavedOk(true)
      }
    } catch (err) {
      setServerError(extractErrorMessage(err, "Gagal memperbarui profil."))
    }
  }

  const isSubmitting = updateMut.isPending

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="text-base flex items-center gap-2">
              <UserCircle className="h-4 w-4 text-primary" /> Identitas Akun
            </CardTitle>
            <CardDescription>
              Ubah nama tampilan dan email yang dipakai untuk login.
            </CardDescription>
          </div>
          {loading && <Spinner size="sm" showDots={false} />}
        </div>
      </CardHeader>

      <Separator />

      <CardContent className="pt-5 space-y-4">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="nama">Nama Lengkap</Label>
              <div className="relative">
                <UserCircle className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                <Input
                  id="nama"
                  type="text"
                  placeholder="Nama lengkap"
                  autoComplete="name"
                  className={`pl-8 ${errors.nama ? "border-red-500 focus-visible:ring-red-500/30" : ""}`}
                  {...register("nama")}
                />
              </div>
              {errors.nama && (
                <p className="text-xs text-red-500">{errors.nama.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <div className="relative">
                <Mail className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                <Input
                  id="email"
                  type="email"
                  placeholder="nama@domain.ac.id"
                  autoComplete="email"
                  className={`pl-8 ${errors.email ? "border-red-500 focus-visible:ring-red-500/30" : ""}`}
                  {...register("email")}
                />
              </div>
              {errors.email && (
                <p className="text-xs text-red-500">{errors.email.message}</p>
              )}
              <p className="text-[11px] text-muted-foreground">
                Mengganti email akan mengubah akun login. Pastikan email baru aktif.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="semester">Semester</Label>
              <div className="relative">
                <GraduationCap className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                <Input
                  id="semester"
                  type="text"
                  placeholder="Contoh: 7"
                  className={`pl-8 ${errors.semester ? "border-red-500 focus-visible:ring-red-500/30" : ""}`}
                  {...register("semester")}
                />
              </div>
              {errors.semester && (
                <p className="text-xs text-red-500">{errors.semester.message}</p>
              )}
            </div>
          </div>

          {serverError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300">
              {serverError}
            </div>
          )}

          {savedOk && !serverError && (
            <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-300">
              <Check className="h-3.5 w-3.5" />
              Identitas berhasil diperbarui.
            </div>
          )}

          {/* Tambahkan blok ini untuk membaca verificationSentTo */}
          {verificationSentTo && !serverError && (
            <div className="flex items-start gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs text-blue-800 dark:border-blue-900/40 dark:bg-blue-950/30 dark:text-blue-300">
              <Mail className="h-4 w-4 mt-0.5 shrink-0" />
              <div>
                Tautan konfirmasi telah dikirim ke <strong>{verificationSentTo}</strong>. 
                Silakan buka email baru Anda dan klik tombol verifikasi agar perubahan email diterapkan.
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => reset({ nama: initialNama, email: initialEmail })}
              disabled={isSubmitting || !isDirty}
            >
              Reset
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting || !isDirty}
              className="gap-1.5"
            >
              {isSubmitting ? (
                <>
                  <Spinner size="sm" showDots={false} />
                  Menyimpan...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  Simpan Perubahan
                </>
              )}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}

// ── Kartu ganti password ─────────────────────────────────────────────────
function PasswordCard() {
  const changePwMut = useChangePassword()
  const [serverError, setServerError] = useState<string | null>(null)
  const [savedOk, setSavedOk] = useState(false)
  

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<PasswordFormValues>({
    resolver: zodResolver(passwordSchema),
    defaultValues: {
      current_password: "",
      new_password: "",
      confirm_password: "",
    },
  })

  useEffect(() => {
    if (isDirty) {
      setSavedOk(false)
      setServerError(null)
    }
  }, [isDirty])

  const onSubmit = async (values: PasswordFormValues) => {
    setServerError(null)
    setSavedOk(false)
    try {
      await changePwMut.mutateAsync({
        current_password: values.current_password,
        new_password: values.new_password,
      })
      reset()
      setSavedOk(true)
    } catch (err) {
      setServerError(extractErrorMessage(err, "Gagal mengganti password."))
    }
  }

  const isSubmitting = changePwMut.isPending

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <Lock className="h-4 w-4 text-primary" /> Keamanan & Password
        </CardTitle>
        <CardDescription>
          Ganti password secara berkala. Minimal 8 karakter dan berbeda dari password lama.
        </CardDescription>
      </CardHeader>

      <Separator />

      <CardContent className="pt-5 space-y-4">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="current_password">Password Lama</Label>
            <PasswordInput
              id="current_password"
              autoComplete="current-password"
              placeholder="Masukkan password saat ini"
              className={
                errors.current_password
                  ? "border-red-500 focus-visible:ring-red-500/30"
                  : ""
              }
              {...register("current_password")}
            />
            {errors.current_password && (
              <p className="text-xs text-red-500">{errors.current_password.message}</p>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="new_password">Password Baru</Label>
              <PasswordInput
                id="new_password"
                autoComplete="new-password"
                placeholder="Minimal 8 karakter"
                className={
                  errors.new_password
                    ? "border-red-500 focus-visible:ring-red-500/30"
                    : ""
                }
                {...register("new_password")}
              />
              {errors.new_password && (
                <p className="text-xs text-red-500">{errors.new_password.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirm_password">Konfirmasi Password Baru</Label>
              <PasswordInput
                id="confirm_password"
                autoComplete="new-password"
                placeholder="Ulangi password baru"
                className={
                  errors.confirm_password
                    ? "border-red-500 focus-visible:ring-red-500/30"
                    : ""
                }
                {...register("confirm_password")}
              />
              {errors.confirm_password && (
                <p className="text-xs text-red-500">{errors.confirm_password.message}</p>
              )}
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 px-3 py-2 text-[11px] text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5 mt-0.5 shrink-0 text-primary" />
            <p>
              Token sesi lain tetap aktif sampai masa berlakunya habis. Untuk
              keamanan ekstra, logout dari perangkat yang tidak dipakai setelah
              mengganti password.
            </p>
          </div>

          {serverError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300">
              {serverError}
            </div>
          )}

          {savedOk && !serverError && (
            <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-300">
              <Check className="h-3.5 w-3.5" />
              Password berhasil diperbarui.
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => reset()}
              disabled={isSubmitting || !isDirty}
            >
              Reset
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting || !isDirty}
              className="gap-1.5"
            >
              {isSubmitting ? (
                <>
                  <Spinner size="sm" showDots={false} />
                  Menyimpan...
                </>
              ) : (
                <>
                  <KeyRound className="h-4 w-4" />
                  Ganti Password
                </>
              )}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}

// ── Kartu ringkasan akun (read-only) ─────────────────────────────────────
function AccountSummaryCard({
  email,
  isActive,
  createdAt,
  quota,
  used,
  nama,
}: {
  email?: string
  isActive?: boolean
  createdAt?: string
  quota: number
  used: number
  nama: string
}) {
  const pct = quota > 0 ? Math.min(100, (used / quota) * 100) : 0

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-primary" /> Ringkasan Akun
        </CardTitle>
        <CardDescription>
          Informasi read-only tentang status akun dan kuota penyimpananmu.
        </CardDescription>
      </CardHeader>

      <Separator />

      <CardContent className="pt-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="h-12 w-12 rounded-full bg-primary text-primary-foreground grid place-items-center font-bold">
            {initialsFromName(nama)}
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold truncate">{nama || "Pengguna"}</div>
            <div className="text-xs text-muted-foreground truncate">{email ?? "—"}</div>
          </div>
          <span
            className={`ml-auto text-[10px] font-medium px-2 py-1 rounded-full border ${
              isActive
                ? "border-emerald-200 text-emerald-700 bg-emerald-50 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-300"
                : "border-red-200 text-red-700 bg-red-50 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300"
            }`}
          >
            {isActive ? "Aktif" : "Nonaktif"}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 px-3 py-2">
            <div className="text-muted-foreground">Terdaftar sejak</div>
            <div className="font-medium mt-0.5">
              {createdAt ? new Date(createdAt).toLocaleDateString("id-ID", {
                day: "2-digit",
                month: "long",
                year: "numeric",
              }) : "—"}
            </div>
          </div>
          <div className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 px-3 py-2">
            <div className="text-muted-foreground">Kuota Penyimpanan</div>
            <div className="font-medium mt-0.5">
              {formatBytes(used)} / {formatBytes(quota)}
            </div>
            <div className="mt-1.5 h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-primary"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
