import { useEffect, useMemo, useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router-dom"
import {
  FileText,
  Trash2,
  ExternalLink,
  Download,
  Pencil,
  Tag as TagIcon,
  Search,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  X,
  Filter,
  CheckSquare,
  Square,
} from "lucide-react"
import { PageHeader } from "@/components/PageHeader"
import { Card, CardContent } from "@/components/ui/card"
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
  useDokumenList,
  useLabels,
  useDeleteDokumen,
  useDownloadUrl,
  useSearchFulltext,
  useEditDokumen,
} from "@/api/hooks"
import type { DokumenOut } from "@/api/endpoints/api.service"
import { formatBytes } from "@/lib/format"

import { api } from "@/api/client"
import { BACKEND_CONFIG } from "@/api/config"


type SortKey = "nama" | "label" | "ukuran" | "tanggal"
type SortDir = "asc" | "desc"

/** Slug URL untuk label — diambil dari nama label di DB (lowercased).
 * Dipakai supaya URL bisa di-share: ``?label=krs`` dll. */
function labelSlug(namaLabel: string): string {
  return namaLabel.toLowerCase().replace(/\s+/g, "")
}

/** URL special-slug untuk tab "Semua" — tidak ada di tabel labels. */
const ALL_SLUG = "all"

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString("id-ID", {
      dateStyle: "medium",
      timeStyle: "short",
    })
  } catch {
    return iso
  }
}

/** Debounce hook kecil untuk menunda eksekusi effect. */
function useDebounced<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(t)
  }, [value, delay])
  return debounced
}

export default function DokumenListPage() {
  // activeLabel disinkronkan dengan URL (?label=<slug>), di mana slug =
  // nama label lowercased (krs/khs/transkrip/sertifikat/lainnya) atau
  // ``all`` untuk tab "Semua". Default "all" kalau param tidak ada /
  // tidak cocok dengan label manapun. Saat labelsQ masih loading dan
  // URL berisi slug valid, kita tetap fallback ke "all" dulu (akan
  // pindah otomatis begitu data label tiba).
  const [searchParams, setSearchParams] = useSearchParams()
  const labelsQ = useLabels()
  const labelSlugParam = searchParams.get("label")
  const slugMatch =
    labelSlugParam === null
      ? null
      : labelsQ.data?.find((l) => labelSlug(l.nama_label) === labelSlugParam) ??
        null
  const activeLabel: "all" | number =
    labelSlugParam === ALL_SLUG || slugMatch == null ? "all" : slugMatch.id_label

  const setActiveLabel = (label: "all" | number) => {
    let nextSlug: string | null
    if (label === "all") {
      nextSlug = null
    } else {
      const found = labelsQ.data?.find((l) => l.id_label === label)
      nextSlug = found ? labelSlug(found.nama_label) : null
    }
    setSearchParams(
      (prev) => {
        const p = new URLSearchParams(prev)
        if (nextSlug === null) {
          p.delete("label")
        } else {
          p.set("label", nextSlug)
        }
        return p
      },
      { replace: true },
    )
  }

  const [search, setSearch] = useState("")
  const debouncedSearch = useDebounced(search.trim(), 250)
  const [sortKey, setSortKey] = useState<SortKey>("tanggal")
  const [sortDir, setSortDir] = useState<SortDir>("desc")
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [bulkDialogOpen, setBulkDialogOpen] = useState(false)
  const [isBulkDownloading, setIsBulkDownloading] = useState(false)

  const handleBulkDownload = async () => {
  const selectedDocs = visibleDocs.filter((d) => selected.has(d.id))
  if (selectedDocs.length === 0) return

  setIsBulkDownloading(true)
  for (const doc of selectedDocs) {
    try {
      const res = await api.get<Blob>(
        `${BACKEND_CONFIG.paths.dokumen.item(doc.id)}/raw`,
        { responseType: "blob", timeout: 5 * 60_000 },
      )
      const ct =
        (res.headers["content-type"] as string | undefined) ||
        doc.tipe_file ||
        "application/octet-stream"
      const blob = res.data.type ? res.data : res.data.slice(0, res.data.size, ct)
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = doc.nama_file_sistem || doc.nama_file_asli || "dokumen"
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (err) {
      console.error(`Gagal mengunduh ${doc.nama_file_sistem}:`, err)
    }
  }
  setIsBulkDownloading(false)
}

  // Ambil SELURUH dokumen (tanpa filter label_id di server) supaya
  // `labelCounts` & `totalDocs` konsisten antar tab. Kalau label_id
  // dikirim ke server, listQ.data hanya berisi dokumen label aktif →
  // tab lain jadi 0 dan badge "Semua" jadi total filter (bukan total
  // keseluruhan). Filter label_id dilakukan client-side di `visibleDocs`.
  const listQ = useDokumenList({
    skip: 0,
    limit: 200,
  })
  const fulltextQ = useSearchFulltext(debouncedSearch)
  const deleteMut = useDeleteDokumen()

  // Reset pilihan saat hasil/filter berubah supaya ID stale tidak nyangkut.
  useEffect(() => {
    setSelected(new Set())
  }, [activeLabel, debouncedSearch])

  const fulltextIds = useMemo(() => {
    if (!debouncedSearch) return null
    return new Set((fulltextQ.data ?? []).map((r) => r.id))
  }, [fulltextQ.data, debouncedSearch])

  // Filter + sort di sisi klien — listQ berisi semua dokumen (lihat
  // pemanggilan useDokumenList di atas). Filter label_id & sort
  // dilakukan di sini agar jumlah per-label di tab tidak ikut berubah
  // ketika user berpindah tab.
  const visibleDocs = useMemo(() => {
    let items = listQ.data?.items ?? []

    if (debouncedSearch && fulltextQ.data) {
      const snippetMap = new Map(fulltextQ.data.map((r) => [r.id, r.snippet]))
      items = items.map((doc) => ({
        ...doc,
        snippet: snippetMap.get(doc.id) ?? null,
      }))
    }

    // Filter per label (client-side, hanya aktif kalau user pilih tab label).
    if (activeLabel !== "all") {
      items = items.filter((d) => d.id_label_final === activeLabel)
    }

    const q = debouncedSearch.toLowerCase()
    const filtered = items.filter((d) => {
      if (!q) return true
      const matchName =
        d.nama_file_sistem.toLowerCase().includes(q) ||
        d.nama_file_asli.toLowerCase().includes(q) ||
        d.tags.some((t) => t.toLowerCase().includes(q))
      // Full-text match: jika backend mengembalikan ID hasil, dokumen
      // masuk hanya kalau ID-nya ada di sana ATAU nama cocok lokal.
      const matchFulltext = fulltextIds ? fulltextIds.has(d.id) : true
      return matchName || matchFulltext
    })

    const sorted = [...filtered].sort((a, b) => {
      const dir = sortDir === "asc" ? 1 : -1
      switch (sortKey) {
        case "nama":
          return a.nama_file_sistem.localeCompare(b.nama_file_sistem) * dir
        case "label":
          return (a.label_nama ?? "").localeCompare(b.label_nama ?? "") * dir
        case "ukuran":
          return (a.ukuran_byte - b.ukuran_byte) * dir
        case "tanggal":
          return (
            (new Date(a.waktu_upload).getTime() -
              new Date(b.waktu_upload).getTime()) *
            dir
          )
      }
    })
    return sorted
  }, [listQ.data, debouncedSearch, fulltextIds, fulltextQ.data, sortKey, sortDir, activeLabel])

  const totalDocs = listQ.data?.total ?? 0
  const visibleCount = visibleDocs.length

  // Hitung jumlah per label (untuk badge di tab) — pakai listQ items.
  const labelCounts = useMemo(() => {
    const counts = new Map<number, number>()
    for (const d of listQ.data?.items ?? []) {
      // Skip dokumen tanpa label_final (PERLU_TINJAUAN yang lolos ke list
      // via include_review). Mereka tidak masuk hitungan label manapun.
      if (d.id_label_final == null) continue
      counts.set(d.id_label_final, (counts.get(d.id_label_final) ?? 0) + 1)
    }
    return counts
  }, [listQ.data])

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"))
    } else {
      setSortKey(key)
      setSortDir(key === "tanggal" ? "desc" : "asc")
    }
  }

  const visibleIds = useMemo(
    () => new Set(visibleDocs.map((d) => d.id)),
    [visibleDocs],
  )

  const allVisibleSelected =
    visibleDocs.length > 0 && visibleDocs.every((d) => selected.has(d.id))
  const someVisibleSelected =
    visibleDocs.some((d) => selected.has(d.id)) && !allVisibleSelected

  const toggleAllVisible = () => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (allVisibleSelected) {
        for (const id of visibleIds) next.delete(id)
      } else {
        for (const id of visibleIds) next.add(id)
      }
      return next
    })
  }

  const toggleOne = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const clearSelection = () => setSelected(new Set())

  const handleBulkDelete = async () => {
    const ids = Array.from(selected)
    setBulkDialogOpen(false)
    let success = 0
    let failed = 0
    // Jalankan paralel; gunakan allSettled agar satu gagal tidak menggugurkan yang lain.
    const results = await Promise.allSettled(
      ids.map((id) => deleteMut.mutateAsync(id)),
    )
    for (const r of results) {
      if (r.status === "fulfilled") success++
      else failed++
    }
    clearSelection()
    if (failed > 0) {
      window.alert(
        `Berhasil menghapus ${success} dokumen. Gagal: ${failed}.`,
      )
    }
  }

  // Simpan listQ.data ke variabel lokal agar TS tidak menyempitkan tipe
  // ke `never` ketika kita melakukan dua kali optional-chain berurutan.
  const listData = listQ.data
  const isInitialLoading =
    listQ.isLoading && visibleDocs.length === 0 && (listData?.total ?? 0) === 0

  return (
    <div className="space-y-4">
      <PageHeader
        title="Dokumen"
        subtitle="Cari, urutkan, dan kelola dokumen akademikmu."
        icon={FileText}
        actions={
          <Button render={<Link to="/unggah" />}>
            Unggah Baru
          </Button>
        }
      />

      {/* ── Search bar ───────────────────────────────────────────── */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari berdasarkan nama file, tag, label atau isi teks (OCR)..."
          className="pl-9 pr-9 h-10"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch("")}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-muted"
            aria-label="Bersihkan pencarian"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* ── Tab panel label ──────────────────────────────────────── */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
          <Filter className="h-3.5 w-3.5" /> Filter:
        </span>
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border bg-card p-1">
          <LabelTab
            id="tab-semua"
            active={activeLabel === "all"}
            onClick={() => setActiveLabel("all")}
            label="Semua"
            count={totalDocs}
          />
          {labelsQ.data?.map((l) => (
            <LabelTab
              key={l.id_label}
              id={`tab-label-${l.id_label}`}
              active={activeLabel === l.id_label}
              onClick={() => setActiveLabel(l.id_label)}
              label={l.nama_label}
              count={labelCounts.get(l.id_label) ?? 0}
            />
          ))}
        </div>
      </div>

      {/* ── Tabel ────────────────────────────────────────────────── */}
      <Card>
        <CardContent className="p-0">
          {isInitialLoading ? (
            <div className="py-12 flex justify-center">
              <Spinner size="md" label="Memuat dokumen..." />
            </div>
          ) : visibleDocs.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground space-y-2">
              {debouncedSearch ? (
                <p>
                  Tidak ada dokumen yang cocok dengan "{debouncedSearch}".
                </p>
              ) : totalDocs === 0 ? (
                <p>
                  Belum ada dokumen.{" "}
                  <Link
                    to="/unggah"
                    className="text-blue-600 hover:underline"
                  >
                    Unggah sekarang
                  </Link>
                  .
                </p>
              ) : (
                <p>Tidak ada dokumen pada label ini.</p>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/30 text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="w-10 py-2.5 pl-3 pr-1">
                      <button
                        type="button"
                        onClick={toggleAllVisible}
                        className="inline-flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                        title={
                          allVisibleSelected
                            ? "Batal pilih semua"
                            : "Pilih semua yang tampil"
                        }
                        aria-label="Pilih semua"
                      >
                        {allVisibleSelected ? (
                          <CheckSquare className="h-4 w-4 text-primary" />
                        ) : someVisibleSelected ? (
                          <CheckSquare className="h-4 w-4 text-primary/50" />
                        ) : (
                          <Square className="h-4 w-4" />
                        )}
                      </button>
                    </th>
                    <SortableTh
                      label="Nama File"
                      active={sortKey === "nama"}
                      dir={sortDir}
                      onClick={() => toggleSort("nama")}
                    />
                    <SortableTh
                      label="Label"
                      active={sortKey === "label"}
                      dir={sortDir}
                      onClick={() => toggleSort("label")}
                    />
                    <SortableTh
                      label="Ukuran"
                      active={sortKey === "ukuran"}
                      dir={sortDir}
                      onClick={() => toggleSort("ukuran")}
                      align="right"
                    />
                    <SortableTh
                      label="Tanggal Upload"
                      active={sortKey === "tanggal"}
                      dir={sortDir}
                      onClick={() => toggleSort("tanggal")}
                    />
                    <th className="px-3 py-2.5 text-left font-medium w-44">Tag</th>
                    <th className="px-3 py-2.5 text-right font-medium w-32 pr-3">
                      Aksi
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visibleDocs.map((doc) => (
                    <DokumenRow
                      key={doc.id}
                      doc={doc}
                      checked={selected.has(doc.id)}
                      onToggle={() => toggleOne(doc.id)}
                      onTagClick={(tag) => setSearch(tag)}
                      onDelete={async () => {
                        if (window.confirm(`Hapus dokumen "${doc.nama_file_sistem}"?`)) {
                          await deleteMut.mutateAsync(doc.id)
                        }
                      }}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── Footer info ─────────────────────────────────────────── */}
      {!isInitialLoading && visibleDocs.length > 0 && (
        <p className="text-xs text-muted-foreground px-1">
          Menampilkan {visibleCount} dari {totalDocs} dokumen.
          {debouncedSearch && fulltextQ.isFetching && (
            <span className="ml-2 inline-flex items-center gap-1">
              <Spinner size="sm" showDots={false} /> mencocokkan OCR...
            </span>
          )}
        </p>
      )}

      {/* ── Floating action bar saat ada item dipilih ───────────── */}
      {selected.size > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-30 shadow-xl border rounded-xl bg-popover px-4 py-2.5 flex items-center gap-3 text-sm">
          <span className="font-medium">
            {selected.size} dipilih
          </span>
          <span className="h-5 w-px bg-border" />
          <Button
            variant="ghost"
            size="sm"
            onClick={clearSelection}
          >
            Batal
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleBulkDownload}
            disabled={isBulkDownloading}
            className="gap-1.5"
          >
            {isBulkDownloading ? (
              <>
                <Spinner size="sm" showDots={false} />
                Mengunduh...
              </>
            ) : (
              <>
                <Download className="h-3.5 w-3.5" />
                Unduh {selected.size} item
              </>
            )}
          </Button>
          <Button
            variant="destructive"
            size="sm"
            onClick={() => setBulkDialogOpen(true)}
            disabled={deleteMut.isPending}
            className="gap-1.5"
          >
            {deleteMut.isPending ? (
              <>
                <Spinner size="sm" showDots={false} />
                Menghapus...
              </>
            ) : (
              <>
                <Trash2 className="h-3.5 w-3.5" />
                Hapus {selected.size} item
              </>
            )}
          </Button>
        </div>
      )}

      {/* ── Dialog konfirmasi hapus massal ──────────────────────── */}
      <Dialog open={bulkDialogOpen} onOpenChange={setBulkDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Hapus {selected.size} dokumen?</DialogTitle>
            <DialogDescription>
              Tindakan ini tidak dapat dibatalkan. Dokumen akan ditandai
              terhapus dan file di MinIO akan dihapus best-effort.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => setBulkDialogOpen(false)}
            >
              Batal
            </Button>
            <Button
              variant="destructive"
              onClick={handleBulkDelete}
            >
              Ya, Hapus
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ── Sub-komponen: tab filter label ─────────────────────────────────────
function LabelTab({
  id,
  active,
  onClick,
  label,
  count,
}: {
  id: string
  active: boolean
  onClick: () => void
  label: string
  count: number
}) {
  return (
    <button
      type="button"
      id={id}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
        active
          ? "bg-primary text-primary-foreground shadow-sm"
          : "text-muted-foreground hover:bg-muted hover:text-foreground"
      }`}
    >
      <span>{label}</span>
      <span
        className={`inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full text-[10px] font-semibold ${
          active
            ? "bg-primary-foreground/20 text-primary-foreground"
            : "bg-muted-foreground/15 text-muted-foreground"
        }`}
      >
        {count}
      </span>
    </button>
  )
}

// ── Sub-komponen: header kolom yang bisa di-sort ───────────────────────
function SortableTh({
  label,
  active,
  dir,
  onClick,
  align = "left",
}: {
  label: string
  active: boolean
  dir: SortDir
  onClick: () => void
  align?: "left" | "right"
}) {
  return (
    <th
      className={`px-3 py-2.5 font-medium ${
        align === "right" ? "text-right" : "text-left"
      }`}
    >
      <button
        type="button"
        onClick={onClick}
        className={`inline-flex items-center gap-1 hover:text-foreground transition-colors ${
          active ? "text-foreground" : ""
        } ${align === "right" ? "ml-auto" : ""}`}
      >
        <span>{label}</span>
        {active ? (
          dir === "asc" ? (
            <ArrowUp className="h-3 w-3" />
          ) : (
            <ArrowDown className="h-3 w-3" />
          )
        ) : (
          <ArrowUpDown className="h-3 w-3 opacity-40" />
        )}
      </button>
    </th>
  )
}

// ── Baris dokumen ─────────────────────────────────────────────────────
// function DokumenRow({
//   doc,
//   checked,
//   onToggle,
//   onTagClick,
//   onDelete,
// }: {
//   doc: DokumenOut
//   checked: boolean
//   onToggle: () => void
//   onTagClick: (tag: string) => void
//   onDelete: () => void | Promise<void>
// }) {
//   const downloadQ = useDownloadUrl(doc.id)
//   const editMut = useEditDokumen()
//   const navigate = useNavigate()


//   const [downloading, setDownloading] = useState(false)
//   const [quickTagOpen, setQuickTagOpen] = useState(false)
//   const [tagsInput, setTagsInput] = useState(doc.tags.join(", "))

//   const handleDoubleClick = () => {
//     setTagsInput(doc.tags.join(", "))
//     setQuickTagOpen(true)
//   }

//   const handleSaveTags = async () => {
//     const parsedTags = tagsInput
//       .split(",")
//       .map((t) => t.trim())
//       .filter(Boolean)

//     await editMut.mutateAsync({
//       id: doc.id,
//       payload: {
//         tags: parsedTags,
//       },
//     })
//     setQuickTagOpen(false)
//   }

//   const handlePreview = async (e: React.MouseEvent) => {
//     e.stopPropagation()
//     try {
//       const res = await downloadQ.refetch()
//       if (res.data?.url) {
//         window.open(res.data.url, "_blank", "noopener,noreferrer")
//       }
//     } catch (error) {
//       console.error("Gagal membuka preview:", error)
//     }
//   }

//   const handleDownloadRaw = async (e: React.MouseEvent) => {
//     e.stopPropagation()
//     setDownloading(true)
//     try {
//       const res = await api.get<Blob>(
//         `${BACKEND_CONFIG.paths.dokumen.item(doc.id)}/raw`,
//         { responseType: "blob", timeout: 5 * 60_000 },
//       )
//       const ct =
//         (res.headers["content-type"] as string | undefined) ||
//         doc.tipe_file ||
//         "application/octet-stream"
//       const blob = res.data.type ? res.data : res.data.slice(0, res.data.size, ct)
//       const url = URL.createObjectURL(blob)
//       const a = document.createElement("a")
//       a.href = url
//       a.download = doc.nama_file_sistem || doc.nama_file_asli || "dokumen"
//       document.body.appendChild(a)
//       a.click()
//       a.remove()
//       setTimeout(() => URL.revokeObjectURL(url), 1000)
//     } catch (err) {
//       console.error("Gagal mengunduh file:", err)
//     } finally {
//       setDownloading(false)
//     }
//   }
//   const openPreviewPage = () => navigate(`/dokumen/view/${doc.id}`)

//   const handleDownload = async (e: React.MouseEvent) => {
//     e.stopPropagation()
//     try {
//       const res = await downloadQ.refetch()
//       if (res.data?.url) {
//         window.open(res.data.url, "_blank", "noopener,noreferrer")
//       }
//     } catch (error) {
//       console.error("Gagal mengambil URL unduhan:", error)
//     }
//   }

//   // Klik baris → buka pratinjau (view-only). Aksi di baris (checkbox, tombol)
//   // memanggil stopPropagation supaya tidak ikut menavigasi. Tombol edit di
//   // baris tetap mengarahkan ke halaman detail (untuk edit metadata).
//   const openPreview = () => navigate(`/dokumen/view/${doc.id}`)

//   // Enter / Space saat baris di-focus → buka pratinjau juga.
//   const onRowKeyDown = (e: React.KeyboardEvent<HTMLTableRowElement>) => {
//     if (e.key === "Enter" || e.key === " ") {
//       const target = e.target as HTMLElement
//       // Abaikan bila fokus ada di tombol/checkbox/link interaktif.
//       if (target.closest("button, a, input, [role='checkbox']")) return
//       e.preventDefault()
//       openPreview()
//     }
//   }

//   return (
//     <>
//     <tr
//       className="border-b last:border-b-0 hover:bg-muted/30 transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-muted/40"
//       // onClick={openPreview}
//       onKeyDown={onRowKeyDown}
//       tabIndex={0}
//       role="link"
//       aria-label={`Buka pratinjau ${doc.nama_file_sistem}`}
//       // title="Klik untuk membuka pratinjau"
//     >
//       <td className="py-2.5 pl-3 pr-1 align-middle" onClick={(e) => e.stopPropagation()}>
//         <button
//           type="button"
//           onClick={onToggle}
//           className="inline-flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
//           aria-label={checked ? "Batal pilih baris" : "Pilih baris"}
//         >
//           {checked ? (
//             <CheckSquare className="h-4 w-4 text-primary" />
//           ) : (
//             <Square className="h-4 w-4" />
//           )}
//         </button>
//       </td>
// {/* ── Kolom 1: Nama File + Snippet ───────────────────────── */}
// <td className="px-3 py-2.5 align-middle">
//   <div className="flex items-center gap-2 min-w-0">
//     <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
//     <span
//       className="font-medium truncate hover:underline cursor-pointer text-primary"
//       title={`Buka pratinjau ${doc.nama_file_sistem}`}
//       onClick={(e) => {
//         e.stopPropagation()
//         openPreview()
//       }}
//     >
//       {doc.nama_file_sistem}
//     </span>
//     {doc.sumber_upload === "EXTENSION" && (
//       <Badge variant="outline" className="text-[10px] shrink-0">
//         Ekstensi
//       </Badge>
//     )}
//   </div>

//   {/* PINDAHKAN SNIPPET KE SINI (DI BAWAH NAMA FILE) */}
//   {doc.snippet && (
//     <div
//       className="text-xs text-muted-foreground mt-1 line-clamp-2 pl-6"
//       dangerouslySetInnerHTML={{ __html: doc.snippet }}
//     />
//   )}
// </td>

// {/* ── Kolom 2: Label (Harus Bersih dari Snippet) ─────────── */}
// <td className="px-3 py-2.5 align-middle">
//   {doc.label_nama ? (
//     <Badge variant="secondary" className="text-[10px]">
//       {doc.label_nama}
//     </Badge>
//   ) : doc.label_prediksi_nama ? (
//     <Badge variant="outline" className="text-[10px] border-orange-200 text-orange-800">
//       {doc.label_prediksi_nama} (prediksi)
//     </Badge>
//   ) : (
//     <span className="text-xs text-muted-foreground">—</span>
//   )}
// </td>
//       <td className="px-3 py-2.5 align-middle text-right text-xs tabular-nums whitespace-nowrap">
//         {formatBytes(doc.ukuran_byte)}
//         <div className="text-[10px] text-muted-foreground">{doc.tipe_file}</div>
//       </td>
//       <td className="px-3 py-2.5 align-middle text-xs whitespace-nowrap">
//         {formatDate(doc.waktu_upload)}
//       </td>
//       {/* <td className="px-3 py-2.5 align-middle">
//         {doc.tags.length > 0 ? (
//           <div className="flex items-center gap-1 flex-wrap max-w-44">
//             {doc.tags.slice(0, 2).map((t) => (
//               <span
//                 key={t}
//                 className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground"
//               >
//                 <TagIcon className="h-2.5 w-2.5" />
//                 {t}
//               </span>
//             ))}
//             {doc.tags.length > 2 && (
//               <span className="text-[10px] text-muted-foreground">
//                 +{doc.tags.length - 2}
//               </span>
//             )}
//           </div>
//         ) : (
//           <span className="text-xs text-muted-foreground">—</span>
//         )}
        
//       </td> */}

//       <td className="px-3 py-2.5 align-middle">
//         {doc.tags.length > 0 ? (
//           <div className="flex items-center gap-1 flex-wrap max-w-44">
//             {doc.tags.map((t) => (
//               <button
//                 type="button"
//                 key={t}
//                 onClick={(e) => {
//                   e.stopPropagation()
//                   onTagClick(t) // SET SEARCH BAR SAAT TAG DIKLIK
//                 }}
//                 className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground hover:bg-primary/10 hover:text-primary transition-colors cursor-pointer"
//                 title={`Cari dokumen dengan tag "${t}"`}
//               >
//                 <TagIcon className="h-2.5 w-2.5" />
//                 {t}
//               </button>
//             ))}
//           </div>
//         ) : (
//           <span className="text-xs text-muted-foreground">—</span>
//         )}
//       </td>
//       <td className="px-3 py-2.5 align-middle" onClick={(e) => e.stopPropagation()}>
//         <div className="flex items-center justify-end gap-1">
//           <Button
//             variant="ghost"
//             size="icon"
//             onClick={handlePreview}
//             title="Pratinjau di tab baru"
//           >
//             <Eye className="h-4 w-4" />
//           </Button>
//           <Button
//             variant="ghost"
//             size="icon"
//             onClick={handleDownloadRaw}
//             disabled={downloading}
//             title="Unduh File"
//           >
//             <Download className={`h-4 w-4 ${downloading ? "animate-pulse text-primary" : ""}`} />
//           </Button>
//           <Button
//             variant="ghost"
//             size="icon"
//             render={<Link to={`/dokumen/${doc.id}`} />}
//             title="Edit detail"
//           >
//             <Pencil className="h-4 w-4" />
//           </Button>
//           <Button
//             variant="ghost"
//             size="icon"
//             onClick={(e) => {
//               e.stopPropagation()
//               onDelete()
//             }}
//             title="Hapus"
//             className="text-red-600 hover:text-red-700"
//           >
//             <Trash2 className="h-4 w-4" />
//           </Button>
//         </div>
//       </td>
//     </tr>
    
//     {/* ── Modal Quick Edit Tag (On-The-Fly) ────────────────── */}
//       <Dialog open={quickTagOpen} onOpenChange={setQuickTagOpen}>
//         <DialogContent className="sm:max-w-md">
//           <DialogHeader>
//             <DialogTitle>Quick Edit Tag</DialogTitle>
//             <DialogDescription>
//               Ubah tag untuk dokumen <strong>{doc.nama_file_sistem}</strong> tanpa berpindah halaman.
//             </DialogDescription>
//           </DialogHeader>
//           <div className="space-y-2 py-2">
//             <label className="text-xs font-medium text-muted-foreground">
//               Daftar Tag (pisahkan dengan koma)
//             </label>
//             <Input
//               value={tagsInput}
//               onChange={(e) => setTagsInput(e.target.value)}
//               placeholder="contoh: kuis, semester-5, revisi"
//               autoFocus
//             />
//           </div>
//           <DialogFooter>
//             <Button variant="ghost" onClick={() => setQuickTagOpen(false)}>
//               Batal
//             </Button>
//             <Button onClick={handleSaveTags} disabled={editMut.isPending}>
//               {editMut.isPending ? "Menyimpan..." : "Simpan Tag"}
//             </Button>
//           </DialogFooter>
//         </DialogContent>
//       </Dialog>
//     </>
//   )
// }

// ── Baris dokumen ─────────────────────────────────────────────────────
function DokumenRow({
  doc,
  checked,
  onToggle,
  onTagClick,
  onDelete,
}: {
  doc: DokumenOut
  checked: boolean
  onToggle: () => void
  onTagClick: (tag: string) => void
  onDelete: () => void | Promise<void>
}) {
  const downloadQ = useDownloadUrl(doc.id)
  const editMut = useEditDokumen()
  const navigate = useNavigate()

  const [downloading, setDownloading] = useState(false)
  const [quickTagOpen, setQuickTagOpen] = useState(false)
  const [tagsInput, setTagsInput] = useState(doc.tags.join(", "))

  const handleDoubleClick = () => {
    setTagsInput(doc.tags.join(", "))
    setQuickTagOpen(true)
  }

  const handleSaveTags = async () => {
    const parsedTags = tagsInput
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)

    await editMut.mutateAsync({
      id: doc.id,
      payload: {
        tags: parsedTags,
      },
    })
    setQuickTagOpen(false)
  }

  const handlePreview = async (e: React.MouseEvent) => {
    e.stopPropagation()
    try {
      const res = await downloadQ.refetch()
      if (res.data?.url) {
        window.open(res.data.url, "_blank", "noopener,noreferrer")
      }
    } catch (error) {
      console.error("Gagal membuka preview:", error)
    }
  }

  const handleDownloadRaw = async (e: React.MouseEvent) => {
    e.stopPropagation()
    setDownloading(true)
    try {
      const res = await api.get<Blob>(
        `${BACKEND_CONFIG.paths.dokumen.item(doc.id)}/raw`,
        { responseType: "blob", timeout: 5 * 60_000 },
      )
      const ct =
        (res.headers["content-type"] as string | undefined) ||
        doc.tipe_file ||
        "application/octet-stream"
      const blob = res.data.type ? res.data : res.data.slice(0, res.data.size, ct)
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = doc.nama_file_sistem || doc.nama_file_asli || "dokumen"
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (err) {
      console.error("Gagal mengunduh file:", err)
    } finally {
      setDownloading(false)
    }
  }

  return (
    <>
      <tr
        className="border-b last:border-b-0 hover:bg-muted/30 transition-colors cursor-pointer select-none"
        
      >
        <td className="py-2.5 pl-3 pr-1 align-middle" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={onToggle}
            className="inline-flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            {checked ? <CheckSquare className="h-4 w-4 text-primary" /> : <Square className="h-4 w-4" />}
          </button>
        </td>

        <td className="px-3 py-2.5 align-middle">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
            <span
              className="font-medium truncate hover:underline text-primary"
              title={`Buka pratinjau ${doc.nama_file_sistem}`}
              onClick={(e) => {
                e.stopPropagation()
                navigate(`/dokumen/view/${doc.id}`)
              }}
            >
              {doc.nama_file_sistem}
            </span>
            {doc.sumber_upload === "EXTENSION" && (
              <Badge variant="outline" className="text-[10px] shrink-0">
                Ekstensi
              </Badge>
            )}
          </div>

          {doc.snippet && (
            <div
              className="text-xs text-muted-foreground mt-1 line-clamp-2 pl-6"
              dangerouslySetInnerHTML={{ __html: doc.snippet }}
            />
          )}
        </td>

        <td className="px-3 py-2.5 align-middle">
          {doc.label_nama ? (
            <Badge variant="secondary" className="text-[10px]">
              {doc.label_nama}
            </Badge>
          ) : doc.label_prediksi_nama ? (
            <Badge variant="outline" className="text-[10px] border-orange-200 text-orange-800">
              {doc.label_prediksi_nama} (prediksi)
            </Badge>
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          )}
        </td>

        <td className="px-3 py-2.5 align-middle text-right text-xs tabular-nums whitespace-nowrap">
          {formatBytes(doc.ukuran_byte)}
          <div className="text-[10px] text-muted-foreground">{doc.tipe_file}</div>
        </td>

        <td className="px-3 py-2.5 align-middle text-xs whitespace-nowrap">
          {formatDate(doc.waktu_upload)}
        </td>

        <td className="px-3 py-2.5 align-middle"
        onDoubleClick={handleDoubleClick}
        title="Double click untuk cepat edit Tag">

          {doc.tags.length > 0 ? (
            <div className="flex items-center gap-1 flex-wrap max-w-44">
              {doc.tags.map((t) => (
                <button
                  type="button"
                  key={t}
                  onClick={(e) => {
                    e.stopPropagation()
                    onTagClick(t)
                  }}
                  className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground hover:bg-primary/10 hover:text-primary transition-colors cursor-pointer"
                  title={`Cari dokumen dengan tag "${t}"`}
                >
                  <TagIcon className="h-2.5 w-2.5" />
                  {t}
                </button>
              ))}
            </div>
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          )}
        </td>

        <td className="px-3 py-2.5 align-middle" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center justify-end gap-1">
            <Button variant="ghost" size="icon" onClick={handlePreview} title="Pratinjau di tab baru">
              <ExternalLink className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="icon" onClick={handleDownloadRaw} disabled={downloading} title="Unduh File">
              <Download className={`h-4 w-4 ${downloading ? "animate-pulse text-primary" : ""}`} />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              render={<Link to={`/dokumen/${doc.id}`} />}
              title="Edit detail lengkap"
            >
              <Pencil className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={(e) => {
                e.stopPropagation()
                onDelete()
              }}
              title="Hapus"
              className="text-red-600 hover:text-red-700"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </td>
      </tr>

      <Dialog open={quickTagOpen} onOpenChange={setQuickTagOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Quick Edit Tag</DialogTitle>
            <DialogDescription>
              Ubah tag untuk dokumen <strong>{doc.nama_file_sistem}</strong> tanpa berpindah halaman.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <label className="text-xs font-medium text-muted-foreground">
              Daftar Tag (pisahkan dengan koma)
            </label>
            <Input
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="contoh: kuis, semester-5, revisi"
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setQuickTagOpen(false)}>
              Batal
            </Button>
            <Button onClick={handleSaveTags} disabled={editMut.isPending}>
              {editMut.isPending ? "Menyimpan..." : "Simpan Tag"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}