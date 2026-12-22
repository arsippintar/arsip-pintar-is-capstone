import { useState } from "react"
import { Link } from "react-router-dom"
import { Search, FileText, Tag as TagIcon, X } from "lucide-react"
import { PageHeader } from "@/components/PageHeader"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Spinner } from "@/components/Spinner"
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

  const nameQ = useSearchByName(tab === "name" ? q : "")
  const fulltextQ = useSearchFulltext(tab === "fulltext" ? q : "")
  const metaQ = useSearchByMetadata(
    tab === "filter"
      ? { label_id: labelId ? Number(labelId) : undefined }
      : {},
  )

  const results =
    tab === "name"
      ? (nameQ.data ?? [])
      : tab === "fulltext"
        ? (fulltextQ.data ?? [])
        : (metaQ.data ?? [])

  const isLoading =
    tab === "name"
      ? nameQ.isLoading
      : tab === "fulltext"
        ? fulltextQ.isLoading
        : metaQ.isLoading

  return (
    <div className="space-y-4">
      <PageHeader
        title="Pencarian"
        subtitle="Cari dokumen berdasarkan nama file, isi teks OCR (FTS), atau label."
        icon={Search}
      />

      <Card className="border-zinc-200/80 dark:border-zinc-800">
        <CardHeader className="pb-3">
          <div className="inline-flex w-fit flex-wrap items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 p-1">
            <TabBtn current={tab} value="name" onClick={setTab}>
              Nama file
            </TabBtn>
            <TabBtn current={tab} value="fulltext" onClick={setTab}>
              Isi teks (FTS)
            </TabBtn>
            <TabBtn current={tab} value="filter" onClick={setTab}>
              Filter label
            </TabBtn>
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {tab !== "filter" ? (
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
              <Input
                placeholder={
                  tab === "name"
                    ? "Cari nama file..."
                    : "Cari kata atau kalimat di dalam dokumen..."
                }
                value={q}
                onChange={(e) => setQ(e.target.value)}
                className="pl-9 pr-9 h-10"
                autoFocus
              />
              {q && (
                <button
                  type="button"
                  onClick={() => setQ("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-muted"
                  aria-label="Bersihkan pencarian"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ) : (
            <select
              value={labelId}
              onChange={(e) => setLabelId(e.target.value)}
              className="h-10 px-3 text-sm rounded-md border border-zinc-200 dark:border-zinc-800 bg-background text-foreground w-full focus:outline-none focus:ring-2 focus:ring-zinc-300 dark:focus:ring-zinc-700"
            >
              <option value="">— Pilih label —</option>
              {labelsQ.data?.map((l) => (
                <option key={l.id_label} value={l.id_label}>
                  {l.nama_label}
                </option>
              ))}
            </select>
          )}

          {isLoading && (
            <div className="py-8 flex justify-center">
              <Spinner size="sm" label="Mencari dokumen..." />
            </div>
          )}

          {!isLoading && results.length === 0 && (
            <p className="text-xs text-muted-foreground py-8 text-center">
              {tab !== "filter" && !q
                ? "Ketik kata kunci untuk mulai mencari."
                : "Tidak ada dokumen yang cocok."}
            </p>
          )}

          {!isLoading && results.length > 0 && (
            <div className="space-y-2 pt-1">
              {results.map((r) => (
                <Link
                  key={r.id}
                  to={`/dokumen/${r.id}`}
                  className="flex items-start gap-3 p-3.5 border border-zinc-200/80 dark:border-zinc-800 rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-900/60 hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors"
                >
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 shrink-0 mt-0.5">
                    <FileText className="h-4 w-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium text-foreground truncate">
                        {r.nama_file_sistem}
                      </span>
                      {r.label_nama && (
                        <Badge variant="secondary" className="text-[10px]">
                          {r.label_nama}
                        </Badge>
                      )}
                    </div>
                    {r.snippet && (
                      <div
                        className="text-xs text-muted-foreground mt-1 line-clamp-2"
                        dangerouslySetInnerHTML={{ __html: r.snippet }}
                      />
                    )}
                    <div className="text-[11px] text-muted-foreground mt-1 flex items-center gap-1.5">
                      <TagIcon className="h-3 w-3 shrink-0" />
                      <span>
                        {r.tipe_file} · {new Date(r.waktu_upload).toLocaleDateString("id-ID")}
                      </span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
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
      className={`px-3 h-8 text-xs font-medium rounded-md transition-colors ${
        active
          ? "bg-zinc-900 text-zinc-50 dark:bg-zinc-100 dark:text-zinc-900 shadow-xs"
          : "text-muted-foreground hover:text-foreground hover:bg-zinc-100 dark:hover:bg-zinc-800/60"
      }`}
    >
      {children}
    </button>
  )
}
