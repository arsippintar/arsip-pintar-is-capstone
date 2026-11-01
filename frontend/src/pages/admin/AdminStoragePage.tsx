import { HardDrive, Users, FileText, Database } from "lucide-react"
import { PageHeader } from "@/components/PageHeader"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Spinner } from "@/components/Spinner"
import {
  useAdminStorageOverview,
  useAdminStorageUsers,
  useAdminStatusDistribution,
} from "@/api/hooks"
import { formatBytes, formatPct, formatDateTime } from "@/lib/format"
import { Link } from "react-router-dom"

export default function AdminStoragePage() {
  const overviewQ = useAdminStorageOverview()
  const usersQ = useAdminStorageUsers()
  const statusQ = useAdminStatusDistribution()

  const overview = overviewQ.data
  const totalUsedPct =
    overview && overview.total_quota > 0
      ? (overview.total_used_reported / overview.total_quota) * 100
      : 0
  const drift =
    overview ? overview.total_used_reported - overview.total_used_live : 0

  return (
    <div className="p-6 space-y-6">
      <PageHeader
        title="Storage Monitor"
        description="Total storage terpakai, breakdown per-user, dan distribusi status dokumen."
        icon={HardDrive}
      />

      {/* 4 kartu overview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2">
              <Users className="h-3.5 w-3.5" />
              Total User
            </CardDescription>
            <CardTitle className="text-3xl">
              {overviewQ.isLoading ? "—" : (overview?.user_count ?? 0)}
            </CardTitle>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2">
              <Database className="h-3.5 w-3.5" />
              Storage Terpakai (reported)
            </CardDescription>
            <CardTitle className="text-3xl">
              {overviewQ.isLoading ? "—" : formatBytes(overview?.total_used_reported ?? 0)}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="text-[11px] text-muted-foreground">
              dari{" "}
              {overview ? formatBytes(overview.total_quota) : "—"}{" "}
              quota total ({formatPct(totalUsedPct, 0)})
            </div>
            <ProgressBar value={totalUsedPct} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2">
              <HardDrive className="h-3.5 w-3.5" />
              Storage Live
            </CardDescription>
            <CardTitle className="text-3xl">
              {overviewQ.isLoading ? "—" : formatBytes(overview?.total_used_live ?? 0)}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="text-[11px] text-muted-foreground">
              jumlah byte file aktif (is_deleted=false)
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2">
              <FileText className="h-3.5 w-3.5" />
              Dokumen
            </CardDescription>
            <CardTitle className="text-3xl">
              {overviewQ.isLoading ? "—" : (overview?.total_docs ?? 0)}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="text-[11px] text-muted-foreground">
              {overview?.total_dihapus ?? 0} dihapus (soft), drift{" "}
              <span className={drift > 0 ? "text-amber-600 font-medium" : ""}>
                {formatBytes(Math.abs(drift))}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Tabel per-user */}
      <Card>
        <CardHeader>
          <CardTitle>Per-User Storage</CardTitle>
          <CardDescription>
            Sorted by usage tertinggi. Klik nama untuk lihat detail & aksi.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {usersQ.isLoading ? (
            <div className="flex justify-center py-8">
              <Spinner size="md" />
            </div>
          ) : usersQ.isError ? (
            <ErrorBox error={usersQ.error} />
          ) : !usersQ.data || usersQ.data.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">
              Belum ada user.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs uppercase tracking-wide text-muted-foreground border-b">
                    <th className="text-left py-2 pr-3">User</th>
                    <th className="text-left py-2 pr-3">Status</th>
                    <th className="text-right py-2 pr-3">Terpakai</th>
                    <th className="text-right py-2 pr-3">Live</th>
                    <th className="text-right py-2 pr-3">Quota</th>
                    <th className="text-left py-2 pr-3 w-48">Penggunaan</th>
                    <th className="text-right py-2 pr-3">Dok</th>
                    <th className="text-right py-2">Key</th>
                  </tr>
                </thead>
                <tbody>
                  {usersQ.data.map((row) => (
                    <tr key={row.id} className="border-b hover:bg-zinc-50 dark:hover:bg-zinc-900/40">
                      <td className="py-2 pr-3 align-top">
                        <Link
                          to={`/admin/users/${row.id}`}
                          className="font-medium hover:underline"
                        >
                          {row.nama}
                        </Link>
                        <div className="text-xs text-muted-foreground">{row.email}</div>
                      </td>
                      <td className="py-2 pr-3 align-top">
                        {row.is_active ? (
                          <Badge variant="secondary" className="text-[10px]">aktif</Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px] text-muted-foreground">
                            nonaktif
                          </Badge>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-right align-top tabular-nums">
                        {formatBytes(row.used_reported)}
                      </td>
                      <td className="py-2 pr-3 text-right align-top tabular-nums text-muted-foreground">
                        {formatBytes(row.used_live)}
                      </td>
                      <td className="py-2 pr-3 text-right align-top tabular-nums">
                        {formatBytes(row.quota)}
                      </td>
                      <td className="py-2 pr-3 align-top">
                        <ProgressBar value={row.pct} />
                        <div className="text-[10px] text-muted-foreground mt-0.5">
                          {formatPct(row.pct)}
                        </div>
                      </td>
                      <td className="py-2 pr-3 text-right align-top tabular-nums">
                        {row.doc_count}
                      </td>
                      <td className="py-2 text-right align-top tabular-nums">
                        {row.api_key_count}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Distribusi status */}
      <Card>
        <CardHeader>
          <CardTitle>Distribusi Status Dokumen</CardTitle>
          <CardDescription>
            Hanya dokumen aktif (is_deleted=false).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {statusQ.isLoading ? (
            <Spinner size="md" />
          ) : statusQ.isError ? (
            <ErrorBox error={statusQ.error} />
          ) : !statusQ.data || statusQ.data.length === 0 ? (
            <p className="text-sm text-muted-foreground">Belum ada dokumen.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {statusQ.data.map((s) => (
                <Badge key={s.status} variant="secondary" className="text-xs px-3 py-1.5">
                  {s.status} <span className="ml-1.5 font-semibold">{s.count}</span>
                </Badge>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <p className="text-[11px] text-muted-foreground">
        Last update:{" "}
        {overviewQ.dataUpdatedAt ? formatDateTime(new Date(overviewQ.dataUpdatedAt).toISOString()) : "—"}
      </p>
    </div>
  )
}

function ProgressBar({ value }: { value: number }) {
  const pct = Math.max(0, Math.min(100, value))
  const color =
    pct >= 95 ? "bg-red-500" : pct >= 80 ? "bg-amber-500" : "bg-emerald-500"
  return (
    <div className="w-full h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
      <div
        className={`h-full ${color} transition-[width] duration-300`}
        style={{ width: `${pct}%` }}
      />
    </div>
  )
}

function ErrorBox({ error }: { error: unknown }) {
  const message =
    (error as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
    (error as Error)?.message ||
    "Gagal memuat data."
  return (
    <div className="text-sm text-red-600 bg-red-50 dark:bg-red-950/30 border border-red-200/60 dark:border-red-900/40 rounded-md px-3 py-2">
      {message}
    </div>
  )
}
