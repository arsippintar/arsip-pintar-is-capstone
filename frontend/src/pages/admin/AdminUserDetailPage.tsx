import { useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import {
  ArrowLeft,
  KeyRound,
  Copy,
  RotateCcw,
  ShieldOff,
  ShieldCheck,
  RefreshCw,
  Trash2,
} from "lucide-react"
import { PageHeader } from "@/components/PageHeader"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/Spinner"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  useAdminUser,
  useAdminApiKeys,
  useUpdateAdminUserQuota,
  useResetAdminUserUsage,
  useResetAdminUserPassword,
  useSetAdminUserActive,
  useCreateAdminApiKeyForUser,
  useDeactivateAdminApiKey,
  useMe,
} from "@/api/hooks"
import { formatBytes, formatDateTime, formatPct } from "@/lib/format"

const GB = 1024 ** 3

export default function AdminUserDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const userQ = useAdminUser(id ?? null)

  return (
    <div className="p-6 space-y-6">
      <Button
        variant="ghost"
        size="sm"
        onClick={() => navigate("/admin/users")}
        className="-ml-2 w-fit"
      >
        <ArrowLeft className="h-3.5 w-3.5 mr-1" /> Kembali ke daftar user
      </Button>

      {userQ.isLoading ? (
        <div className="flex justify-center py-12">
          <Spinner size="md" />
        </div>
      ) : userQ.isError ? (
        <ErrorCard error={userQ.error} />
      ) : !userQ.data ? (
        <Card>
          <CardContent className="pt-6 text-sm text-muted-foreground">
            User tidak ditemukan.
          </CardContent>
        </Card>
      ) : (
        <>
          <PageHeader
            title={userQ.data.nama}
            description={userQ.data.email}
            breadcrumbs={[
              { label: "Admin", href: "/admin/storage" },
              { label: "Users", href: "/admin/users" },
              { label: userQ.data.nama },
            ]}
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <UserInfoCard user={userQ.data} />
            <UserStorageCard user={userQ.data} />
          </div>

          <UserApiKeysSection userId={userQ.data.id} userEmail={userQ.data.email} />
        </>
      )}
    </div>
  )
}

function UserInfoCard({ user }: { user: NonNullable<ReturnType<typeof useAdminUser>["data"]> }) {
  const setActiveM = useSetAdminUserActive()
  const resetPwM = useResetAdminUserPassword()
  const meQ = useMe()
  // Guard FE: tombol hapus/nonaktif akun sendiri di-disable. Backend
  // juga reject (lihat admin/router.py::set_user_active_endpoint) tapi
  // disable di FE supaya admin tidak bingung klik tombol yang hasilnya
  // error.
  const isSelf = meQ.data?.user?.id === user.id
  const [pwResult, setPwResult] = useState<{ password: string } | null>(null)
  const [showPwDialog, setShowPwDialog] = useState(false)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Informasi Akun</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <Row label="User ID" value={<code className="text-xs">{user.id}</code>} />
        <Row
          label="Status"
          value={
            user.is_active ? (
              <Badge variant="secondary">aktif</Badge>
            ) : (
              <Badge variant="outline">nonaktif</Badge>
            )
          }
        />
        <Row label="Bergabung" value={<span className="text-xs">{formatDateTime(user.created_at)}</span>} />
        <Row label="Dokumen" value={<span>{user.doc_count}</span>} />
        <Row label="API Key" value={<span>{user.api_key_count}</span>} />
        <Row
          label="Upload terakhir"
          value={
            <span className="text-xs">{formatDateTime(user.last_upload_at)}</span>
          }
        />

        <div className="pt-3 border-t flex flex-wrap gap-2">
          {isSelf && (
            <p className="w-full text-[11px] text-muted-foreground bg-amber-50 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-900/40 rounded-md px-2.5 py-1.5">
              Anda melihat akun sendiri — tombol yang bisa membuat Anda
              kehilangan akses (nonaktifkan, reset password) disembunyikan.
              Gunakan halaman <strong>Profil</strong> untuk mengubah data
              Anda.
            </p>
          )}
          {!isSelf && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  if (
                    window.confirm(
                      user.is_active
                        ? `Nonaktifkan ${user.email}? User tidak akan bisa login, data tetap ada.`
                        : `Aktifkan kembali ${user.email}?`,
                    )
                  ) {
                    setActiveM.mutate({ id: user.id, isActive: !user.is_active })
                  }
                }}
                disabled={setActiveM.isPending}
              >
                {user.is_active ? (
                  <>
                    <ShieldOff className="h-3 w-3 mr-1" /> Nonaktifkan
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-3 w-3 mr-1" /> Aktifkan
                  </>
                )}
              </Button>

              <Button
                size="sm"
                variant="outline"
                className="border-red-200/60 text-red-700 hover:bg-red-50 dark:border-red-900/40 dark:hover:bg-red-950/30"
                onClick={() => {
                  if (
                    window.confirm(
                      `Reset password untuk ${user.email}?\n\nPassword baru akan ditampilkan SEKALI. Pastikan sampaikan ke user.`,
                    )
                  ) {
                    resetPwM.mutate(user.id, {
                      onSuccess: (res) => {
                        setPwResult({ password: res.new_password })
                        setShowPwDialog(true)
                      },
                    })
                  }
                }}
                disabled={resetPwM.isPending}
              >
                <RefreshCw className="h-3 w-3 mr-1" /> Reset Password
              </Button>
            </>
          )}
        </div>
      </CardContent>

      <Dialog open={showPwDialog} onOpenChange={setShowPwDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Password Baru untuk {user.email}</DialogTitle>
            <DialogDescription>
              Salin sekarang — hanya ditampilkan sekali. Backend hanya menyimpan hash.
            </DialogDescription>
          </DialogHeader>
          <div className="bg-zinc-100 dark:bg-zinc-900 rounded-md p-3 font-mono text-sm flex items-center justify-between gap-2">
            <span className="break-all flex-1">{pwResult?.password ?? ""}</span>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                if (pwResult?.password) {
                  navigator.clipboard.writeText(pwResult.password)
                }
              }}
            >
              <Copy className="h-3.5 w-3.5" />
            </Button>
          </div>
          <DialogFooter>
            <Button onClick={() => setShowPwDialog(false)}>Tutup</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}

function UserStorageCard({
  user,
}: {
  user: NonNullable<ReturnType<typeof useAdminUser>["data"]>
}) {
  const updateQuotaM = useUpdateAdminUserQuota()
  const resetUsageM = useResetAdminUserUsage()
  const [val, setVal] = useState((user.kuota_penyimpanan_byte / GB).toFixed(2))
  const pct = user.kuota_penyimpanan_byte
    ? (user.penyimpanan_terpakai_byte / user.kuota_penyimpanan_byte) * 100
    : 0

  return (
    <Card>
      <CardHeader>
        <CardTitle>Storage</CardTitle>
        <CardDescription>
          Override quota atau nol-kan counter usage. Tindakan ini tidak menyentuh data dokumen.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <div className="flex items-baseline justify-between text-xs mb-1">
            <span className="font-medium">{formatBytes(user.penyimpanan_terpakai_byte)}</span>
            <span className="text-muted-foreground">
              dari {formatBytes(user.kuota_penyimpanan_byte)} ({formatPct(pct, 0)})
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
            <div
              className={`h-full transition-[width] duration-300 ${
                pct >= 95 ? "bg-red-500" : pct >= 80 ? "bg-amber-500" : "bg-emerald-500"
              }`}
              style={{ width: `${Math.min(100, pct)}%` }}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium">Quota (GB, cap 10240 = 10 TB)</label>
          <div className="flex gap-2">
            <Input
              type="number"
              value={val}
              onChange={(e) => setVal(e.target.value)}
              step="0.5"
              min={0}
              max={10240}
              className="h-8 text-xs w-32"
            />
            <Button
              size="sm"
              onClick={() => {
                const gb = parseFloat(val)
                if (Number.isFinite(gb) && gb >= 0 && gb <= 10240) {
                  updateQuotaM.mutate({
                    id: user.id,
                    newQuota: Math.round(gb * GB),
                  })
                }
              }}
              disabled={updateQuotaM.isPending}
            >
              Simpan Quota
            </Button>
          </div>
        </div>

        <div className="pt-2 border-t">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              if (
                window.confirm(
                  `Reset usage untuk ${user.email}?\n\nCounter akan di-nolkan. Data dokumen TIDAK dihapus. Upload berikutnya mulai dari 0.`,
                )
              ) {
                resetUsageM.mutate(user.id)
              }
            }}
            disabled={resetUsageM.isPending}
          >
            <RotateCcw className="h-3 w-3 mr-1" />
            {resetUsageM.isPending ? "Mereset..." : "Reset Usage ke 0"}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function UserApiKeysSection({
  userId,
  userEmail,
}: {
  userId: string
  userEmail: string
}) {
  const keysQ = useAdminApiKeys({ user_id: userId })
  const createM = useCreateAdminApiKeyForUser()
  const deactivateM = useDeactivateAdminApiKey()
  const [newKey, setNewKey] = useState<{ plain: string; id: number } | null>(null)

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <CardTitle>API Keys ({keysQ.data?.length ?? 0})</CardTitle>
            <CardDescription>
              Generate key baru akan menampilkan plain value sekali — salin langsung ke {userEmail}.
            </CardDescription>
          </div>
          <Button
            size="sm"
            onClick={() => {
              if (window.confirm(`Generate 1 API key baru untuk ${userEmail}?`)) {
                createM.mutate(userId, {
                  onSuccess: (res) => {
                    setNewKey({ plain: res.plain_key, id: res.id_api_key })
                  },
                })
              }
            }}
            disabled={createM.isPending}
          >
            <KeyRound className="h-3.5 w-3.5 mr-1" />
            {createM.isPending ? "Membuat..." : "Generate Key"}
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {keysQ.isLoading ? (
          <Spinner size="md" />
        ) : !keysQ.data || keysQ.data.length === 0 ? (
          <p className="text-sm text-muted-foreground py-2">Belum ada API key.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs uppercase tracking-wide text-muted-foreground border-b">
                  <th className="text-left py-2 pr-3">ID</th>
                  <th className="text-left py-2 pr-3">Status</th>
                  <th className="text-left py-2 pr-3">Dibuat</th>
                  <th className="text-left py-2 pr-3">Terakhir Dipakai</th>
                  <th className="text-right py-2">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {keysQ.data.map((k) => (
                  <tr key={k.id_api_key} className="border-b">
                    <td className="py-2 pr-3 tabular-nums">#{k.id_api_key}</td>
                    <td className="py-2 pr-3">
                      {k.is_active ? (
                        <Badge variant="secondary" className="text-[10px]">aktif</Badge>
                      ) : (
                        <Badge variant="outline" className="text-[10px]">nonaktif</Badge>
                      )}
                    </td>
                    <td className="py-2 pr-3 text-xs">{formatDateTime(k.created_at)}</td>
                    <td className="py-2 pr-3 text-xs">{formatDateTime(k.last_used_at)}</td>
                    <td className="py-2 text-right">
                      {k.is_active && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            if (window.confirm(`Deactivate API key #${k.id_api_key}?`)) {
                              deactivateM.mutate(k.id_api_key)
                            }
                          }}
                          disabled={deactivateM.isPending}
                          className="text-red-600 hover:text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>

      <Dialog open={Boolean(newKey)} onOpenChange={(o) => !o && setNewKey(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>API Key Baru untuk {userEmail}</DialogTitle>
            <DialogDescription>
              Simpan sekarang — plain key hanya ditampilkan sekali. Backend hanya menyimpan hash.
            </DialogDescription>
          </DialogHeader>
          <div className="bg-zinc-100 dark:bg-zinc-900 rounded-md p-3 font-mono text-xs flex items-center justify-between gap-2">
            <span className="break-all flex-1">{newKey?.plain ?? ""}</span>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => newKey && navigator.clipboard.writeText(newKey.plain)}
            >
              <Copy className="h-3.5 w-3.5" />
            </Button>
          </div>
          <DialogFooter>
            <Button onClick={() => setNewKey(null)}>Tutup</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between text-sm gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span>{value}</span>
    </div>
  )
}

function ErrorCard({ error }: { error: unknown }) {
  const r = (error as { response?: { data?: { detail?: string } } })?.response
  const msg = r?.data?.detail || (error as Error)?.message || "Gagal memuat data."
  return (
    <Card>
      <CardContent className="pt-6 text-sm text-red-600">{msg}</CardContent>
    </Card>
  )
}
