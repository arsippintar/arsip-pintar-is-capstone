import { useState } from "react"
import { Link } from "react-router-dom"
import { Search, FileText, Tag as TagIcon } from "lucide-react"
import { PageHeader } from "@/components/PageHeader"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import {
  useSearchByName,
  useSearchFulltext,
  useSearchByMetadata,
  useLabels,
} from "@/api/hooks"

type Tab = "name" | "fulltext" | "filter"

export default function SearchPage() {
  const [tab, setTab] = useState<Tab>("name")
  const [q, setQ] = useState("")
  const [labelId, setLabelId] = useState("")
  const labelsQ = useLabels()

  // Tiga query hidup terpisah, hanya yang aktif yang enabled di hook.
  const nameQ = useSearchByName(tab === "name" ? q : "")
  const fulltextQ = useSearchFulltext(tab === "fulltext" ? q : "")
  const metaQ = useSearchByMetadata(
    tab === "filter"
      ? { label_id: labelId ? Number(labelId) : undefined }
      : {},
  )

  const results =
    tab === "name" ? nameQ.data ?? [] :
    tab === "fulltext" ? fulltextQ.data ?? [] :
    metaQ.data ?? []

  const isLoading =
    tab === "name" ? nameQ.isLoading :
    tab === "fulltext" ? fulltextQ.isLoading :
    metaQ.isLoading

  return (
    <div className="space-y-4">
      <PageHeader
        title="Pencarian"
        subtitle="Cari dokumen berdasarkan nama, isi teks (FTS), atau label."
        icon={Search}
      />

      <Card>
        <CardHeader className="pb-2">
          <div className="flex gap-2">
            <TabBtn current={tab} value="name" onClick={setTab}>Nama file</TabBtn>
            <TabBtn current={tab} value="fulltext" onClick={setTab}>Isi teks (FTS)</TabBtn>
            <TabBtn current={tab} value="filter" onClick={setTab}>Filter label</TabBtn>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {tab !== "filter" && (
            <Input
              placeholder={tab === "name" ? "Cari nama file..." : "Cari teks dalam dokumen..."}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              autoFocus
            />
          )}
          {tab === "filter" && (
            <select
              value={labelId}
              onChange={(e) => setLabelId(e.target.value)}
              className="h-9 px-3 text-sm rounded-md border bg-background w-full"
            >
              <option value="">— Pilih label —</option>
              {labelsQ.data?.map((l) => (
                <option key={l.id_label} value={l.id_label}>{l.nama_label}</option>
              ))}
            </select>
          )}

          {isLoading && (
            <p className="text-xs text-muted-foreground">Mencari...</p>
          )}

          {!isLoading && results.length === 0 && (
            <p className="text-xs text-muted-foreground py-4 text-center">
              {tab !== "filter" && !q ? "Ketik untuk mulai mencari." : "Tidak ada hasil."}
            </p>
          )}

          {results.map((r) => (
            <div key={r.id} className="flex items-center gap-3 p-3 border rounded-lg">
              <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
              <div className="flex-1 min-w-0">
                <Link to={`/dokumen/${r.id}`} className="text-sm font-medium hover:underline">
                  {r.nama_file_sistem}
                </Link>
                {r.label_nama && (
                  <Badge variant="secondary" className="ml-2 text-[10px]">
                    {r.label_nama}
                  </Badge>
                )}
                {r.snippet && (
                  <div
                    className="text-xs text-muted-foreground mt-0.5 line-clamp-2"
                    dangerouslySetInnerHTML={{ __html: r.snippet }}
                  />
                )}
                <div className="text-[11px] text-muted-foreground mt-0.5">
                  <TagIcon className="inline h-3 w-3 mr-1" />
                  {r.tipe_file} · {new Date(r.waktu_upload).toLocaleDateString("id-ID")}
                </div>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}

function TabBtn({
  current,
  value,
  onClick,
  children,
}: {
  current: Tab
  value: Tab
  onClick: (t: Tab) => void
  children: React.ReactNode
}) {
  const active = current === value
  return (
    <button
      type="button"
      onClick={() => onClick(value)}
      className={`px-3 h-8 text-sm rounded-md border transition-colors ${
        active ? "bg-primary text-primary-foreground border-primary" : "bg-background hover:bg-accent"
      }`}
    >
      {children}
    </button>
  )
}
