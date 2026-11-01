import { useMemo, useState } from "react"
import { Copy, KeyRound, Search, Trash2, Users } from "lucide-react"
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
  useAdminUsers,
  useAdminApiKeys,
  useCreateAdminApiKeysBulk,
  useDeactivateAdminApiKey,
} from "@/api/hooks"

export default function AdminApiKeysPage() {
  const [search, setSearch] = useState("")
  const [filterUserId, setFilterUserId] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkResult, setBulkResult] = useState<Array<{ email: string; plain: string }> | null>(null)

  const usersQ = useAdminUsers()
  const keysQ = useAdminApiKeys({
    user_id: filterUserId ?? undefined,
    search: search.trim() || undefined,
  })
  const bulkM = useCreateAdminApiKeysBulk()
  const deactivateM = useDeactivateAdminApiKey()

  const filteredUsers = useMemo(() => {
    if (!usersQ.data) return []
    if (!search.trim()) return usersQ.data
    const s = search.trim().toLowerCase()
    return usersQ.data.filter(
      (u) => u.nama.toLowerCase().includes(s) || u.email.toLowerCase().includes(s),
    )
  }, [usersQ.data, search])

  const toggle = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <div className="p-6 space-y-6">
      <PageHeader
        title="API Key Management"
        description="List semua API key. Generate 1 key per user untuk banyak user sekaligus."
        icon={KeyRound}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Bulk generate */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-4 w-4" /> Generate Bulk
            </CardTitle>
            <CardDescription>
              Pilih user dari daftar di bawah, klik "Generate {selectedIds.size} Key". Plain key
              ditampilkan sekali per user.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="relative">
              <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Cari user..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 h-9"
              />
            </div>
            <div className="border rounded-md max-h-64 overflow-y-auto divide-y">
              {filteredUsers.length === 0 ? (
                <p className="text-sm text-muted-foreground p-3">Tidak ada user.</p>
              ) : (
                filteredUsers.map((u) => (
                  <label
                    key={u.id}
                    className="flex items-center gap-2 px-3 py-2 hover:bg-zinc-50 dark:hover:bg-zinc-900/40 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedIds.has(u.id)}
                      onChange={() => toggle(u.id)}
                      className="rounded"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">{u.nama}</div>
                      <div className="text-xs text-muted-foreground truncate">{u.email}</div>
                    </div>
                  </label>
                ))
              )}
            </div>
            <Button
              disabled={selectedIds.size === 0 || bulkM.isPending}
              onClick={() => {
                if (
                  window.confirm(
                    `Generate ${selectedIds.size} API key (1 per user)?\n\nPlain keys akan ditampilkan sekali.`,
                  )
                ) {
                  bulkM.mutate(Array.from(selectedIds), {
                    onSuccess: (res) => {
                      setBulkResult(
                        res.map((r) => ({ email: r.user_email, plain: r.plain_key })),
                      )
                      setSelectedIds(new Set())
                    },
                  })
                }
              }}
              className="w-full"
            >
              <KeyRound className="h-3.5 w-3.5 mr-1" />
              {bulkM.isPending
                ? "Membuat..."
                : `Generate ${selectedIds.size} Key`}
            </Button>
          </CardContent>
        </Card>

        {/* Daftar semua key */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <CardTitle>Semua API Key</CardTitle>
              <Badge variant="secondary">{keysQ.data?.length ?? 0}</Badge>
            </div>
            <CardDescription>
              Klik "Hanya user ini" di kolom User untuk memfilter tabel di bawah.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {filterUserId && (
              <div className="flex items-center justify-between text-xs bg-zinc-100 dark:bg-zinc-900 rounded-md px-3 py-1.5 mb-2">
                <span>Filter aktif untuk 1 user</span>
                <button
                  type="button"
                  onClick={() => setFilterUserId(null)}
                  className="text-primary hover:underline"
                >
                  reset
                </button>
              </div>
            )}
            {keysQ.isLoading ? (
              <Spinner size="md" />
            ) : !keysQ.data || keysQ.data.length === 0 ? (
              <p className="text-sm text-muted-foreground py-2">Belum ada API key.</p>
            ) : (
              <div className="overflow-x-auto max-h-96">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-card">
                    <tr className="text-xs uppercase tracking-wide text-muted-foreground border-b">
                      <th className="text-left py-2 pr-2">User</th>
                      <th className="text-left py-2 pr-2">Status</th>
                      <th className="text-left py-2 pr-2">ID</th>
                      <th className="text-right py-2">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {keysQ.data.map((k) => (
                      <tr key={k.id_api_key} className="border-b">
                        <td className="py-1.5 pr-2 align-top">
                          <div className="font-medium text-xs">{k.user_nama}</div>
                          <button
                            type="button"
                            onClick={() => setFilterUserId(k.id_user)}
                            className="text-[10px] text-primary hover:underline"
                          >
                            {k.user_email}
                          </button>
                        </td>
                        <td className="py-1.5 pr-2 align-top">
                          {k.is_active ? (
                            <Badge variant="secondary" className="text-[10px]">aktif</Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px]">nonaktif</Badge>
                          )}
                        </td>
                        <td className="py-1.5 pr-2 tabular-nums text-xs">#{k.id_api_key}</td>
                        <td className="py-1.5 text-right align-top">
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
                              className="h-7 w-7 p-0 text-red-600 hover:bg-red-50"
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
        </Card>
      </div>

      <Dialog open={Boolean(bulkResult)} onOpenChange={(o) => !o && setBulkResult(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>API Key Baru — Salin Sekarang</DialogTitle>
            <DialogDescription>
              Plain key hanya ditampilkan sekali. Backend hanya menyimpan hash.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {bulkResult?.map((row) => (
              <div
                key={row.email}
                className="flex items-center gap-2 bg-zinc-100 dark:bg-zinc-900 rounded-md px-3 py-2"
              >
                <span className="text-xs font-medium w-40 truncate">{row.email}</span>
                <code className="text-xs flex-1 break-all font-mono">{row.plain}</code>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => navigator.clipboard.writeText(row.plain)}
                >
                  <Copy className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button onClick={() => setBulkResult(null)}>Selesai</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
