import { useMemo, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { Users, Search, RotateCcw, Settings } from "lucide-react"
import { PageHeader } from "@/components/PageHeader"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Spinner } from "@/components/Spinner"
import {
  useAdminUsers,
  useResetAdminUserUsage,
  useUpdateAdminUserQuota,
} from "@/api/hooks"
import { formatBytes, formatPct, formatDateTime } from "@/lib/format"

const GB = 1024 ** 3

export default function AdminUsersPage() {
  const [search, setSearch] = useState("")
  const usersQ = useAdminUsers(search)
  const resetUsageM = useResetAdminUserUsage()
  const updateQuotaM = useUpdateAdminUserQuota()
  const navigate = useNavigate()

  const filtered = useMemo(() => {
    if (!usersQ.data) return []
    if (!search.trim()) return usersQ.data
    const s = search.trim().toLowerCase()
    return usersQ.data.filter(
      (u) => u.nama.toLowerCase().includes(s) || u.email.toLowerCase().includes(s),
    )
  }, [usersQ.data, search])

  return (
    <div className="p-6 space-y-6">
      <PageHeader
        title="User Management"
        description="Daftar semua user. Reset usage, override kuota, buka detail per-user."
        icon={Users}
      />

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <CardTitle>Daftar User</CardTitle>
              <CardDescription>{filtered.length} user ditampilkan</CardDescription>
            </div>
            <div className="relative w-full max-w-xs">
              <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Cari nama atau email..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 h-9"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {usersQ.isLoading ? (
            <div className="flex justify-center py-8">
              <Spinner size="md" />
            </div>
          ) : usersQ.isError ? (
            <div className="text-sm text-red-600">{getErrorMessage(usersQ.error)}</div>
          ) : filtered.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">
              Tidak ada user cocok.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs uppercase tracking-wide text-muted-foreground border-b">
                    <th className="text-left py-2 pr-3">User</th>
                    <th className="text-left py-2 pr-3">Status</th>
                    <th className="text-left py-2 pr-3">Penggunaan</th>
                    <th className="text-left py-2 pr-3 w-56">Quota</th>
                    <th className="text-left py-2 pr-3">Bergabung</th>
                    <th className="text-right py-2">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((u) => {
                    const pct = u.kuota_penyimpanan_byte
                      ? (u.penyimpanan_terpakai_byte / u.kuota_penyimpanan_byte) * 100
                      : 0
                    return (
                      <tr key={u.id} className="border-b hover:bg-zinc-50 dark:hover:bg-zinc-900/40">
                        <td className="py-2 pr-3 align-top">
                          <Link
                            to={`/admin/users/${u.id}`}
                            className="font-medium hover:underline"
                          >
                            {u.nama}
                          </Link>
                          <div className="text-xs text-muted-foreground">{u.email}</div>
                        </td>
                        <td className="py-2 pr-3 align-top">
                          {u.is_active ? (
                            <Badge variant="secondary" className="text-[10px]">aktif</Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px]">
                              nonaktif
                            </Badge>
                          )}
                        </td>
                        <td className="py-2 pr-3 align-top tabular-nums">
                          {formatBytes(u.penyimpanan_terpakai_byte)}
                        </td>
                        <td className="py-2 pr-3 align-top">
                          <QuotaEditor
                            used={u.penyimpanan_terpakai_byte}
                            quota={u.kuota_penyimpanan_byte}
                            pct={pct}
                            onChange={(newQuota) =>
                              updateQuotaM.mutate({ id: u.id, newQuota })
                            }
                          />
                        </td>
                        <td className="py-2 pr-3 text-xs align-top whitespace-nowrap">
                          {formatDateTime(u.created_at)}
                        </td>
                        <td className="py-2 text-right align-top whitespace-nowrap">
                          <div className="flex justify-end gap-1">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                if (
                                  window.confirm(
                                    `Reset usage untuk ${u.email}?\n\nCounter akan di-nolkan. Upload berikutnya mulai dari 0.`,
                                  )
                                ) {
                                  resetUsageM.mutate(u.id)
                                }
                              }}
                              disabled={resetUsageM.isPending}
                              title="Set penyimpanan_terpakai_byte = 0"
                            >
                              <RotateCcw className="h-3 w-3" />
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => navigate(`/admin/users/${u.id}`)}
                              title="Detail & aksi"
                            >
                              <Settings className="h-3 w-3" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function QuotaEditor({
  used: _used,
  quota,
  pct,
  onChange,
}: {
  used: number
  quota: number
  pct: number
  onChange: (newQuota: number) => void
}) {
  const [editing, setEditing] = useState(false)
  const [val, setVal] = useState((quota / GB).toFixed(2))
  const submit = () => {
    const gb = parseFloat(val)
    if (Number.isFinite(gb) && gb >= 0 && gb <= 10240) {
      onChange(Math.round(gb * GB))
      setEditing(false)
    }
  }
  return (
    <div className="space-y-0.5">
      <div className="text-xs tabular-nums">
        <span className="font-medium">{formatPct(pct, 0)}</span>
        <span className="text-muted-foreground ml-2">
          {formatBytes(quota)} quota
        </span>
      </div>
      <div className="w-full h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
        <div
          className={`h-full transition-[width] duration-300 ${
            pct >= 95 ? "bg-red-500" : pct >= 80 ? "bg-amber-500" : "bg-emerald-500"
          }`}
          style={{ width: `${Math.min(100, pct)}%` }}
        />
      </div>
      {editing ? (
        <div className="flex gap-1 mt-1">
          <Input
            type="number"
            value={val}
            onChange={(e) => setVal(e.target.value)}
            className="h-7 text-xs w-20"
            step="0.5"
            min={0}
            max={10240}
          />
          <span className="text-xs text-muted-foreground self-center">GB</span>
          <Button size="sm" variant="ghost" onClick={() => setEditing(false)} className="h-7 px-2">
            ✕
          </Button>
          <Button size="sm" onClick={submit} className="h-7 px-2">
            Simpan
          </Button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="text-[10px] text-primary hover:underline"
        >
          ubah quota
        </button>
      )}
    </div>
  )
}

function getErrorMessage(error: unknown): string {
  const r = (error as { response?: { data?: { detail?: string } } })?.response
  return r?.data?.detail || (error as Error)?.message || "Gagal memuat data."
}
