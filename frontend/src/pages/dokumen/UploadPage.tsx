import { useState, useRef } from "react"
import { useNavigate } from "react-router-dom"
import {
  UploadCloud,
  FilePlus2,
  X,
  FileWarning,
  CheckCircle2,
  ExternalLink,
  FileText,
} from "lucide-react"
import { PageHeader } from "@/components/PageHeader"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Spinner } from "@/components/Spinner"
import {
  useUploadDokumen,
  useReviewQueue,
  useLabels,
  useKonfirmasiLabel,
  useDownloadUrl,
} from "@/api/hooks"
import { DokumenStatus } from "@/lib/status"
import type { DokumenOut } from "@/api/endpoints/api.service"

const ACCEPT =
  ".pdf,.png,.jpg,.jpeg,.webp,.tiff,.tif,application/pdf,image/png,image/jpeg,image/webp,image/tiff"
const MAX_BYTES = 10 * 1024 * 1024 // PRD NFR #1

export default function UploadPage() {
  const navigate = useNavigate()
  const fileRef = useRef<HTMLInputElement | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [tags, setTags] = useState("")
  const [progress, setProgress] = useState(0)
  const [isDragging, setIsDragging] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const upload = useUploadDokumen()

  const handlePick = (f: File | null) => {
    setError(null)
    if (!f) {
      setFile(null)
      return
    }
    if (f.size > MAX_BYTES) {
      setError(`File terlalu besar. Maksimal ${MAX_BYTES / (1024 * 1024)} MB.`)
      return
    }
    setFile(f)
  }

  const handleDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault()
    setIsDragging(false)
    const dropped = e.dataTransfer.files?.[0] ?? null
    handlePick(dropped)
  }

  const handleSubmit = async () => {
    if (!file) return
    setError(null)
    setProgress(0)
    try {
      const tagList = tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)
      const res = await upload.mutateAsync({ file, tags: tagList })
      if (res.status === DokumenStatus.TERKLASIFIKASI) {
        navigate("/dokumen", { replace: true })
      } else if (res.status === DokumenStatus.PERLU_TINJAUAN) {
        setFile(null)
        setTags("")
        setError(
          `Akurasi OCR rendah (${(res.confidence * 100).toFixed(0)}%). ` +
            `Pilih label yang sesuai di bawah.`,
        )
      }
    } catch (err: unknown) {
      const detail =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ??
        (err as Error).message ??
        "Unggah gagal."
      setError(detail)
      setProgress(0)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Unggah Dokumen"
        subtitle="File akan diproses di RAM (OCR + klasifikasi otomatis) sebelum disimpan ke MinIO."
        icon={FilePlus2}
      />

      <Card className="border-zinc-200/80 dark:border-zinc-800">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold text-foreground">Pilih file</CardTitle>
          <CardDescription>
            Format didukung: PDF, PNG, JPG, JPEG, WebP, TIFF. Ukuran maksimal 10 MB.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!file ? (
            <label
              onDragOver={(e) => {
                e.preventDefault()
                setIsDragging(true)
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`border-2 border-dashed rounded-xl p-10 flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors ${
                isDragging
                  ? "border-zinc-900 bg-zinc-100/70 dark:border-zinc-100 dark:bg-zinc-900"
                  : "border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900/50 hover:border-zinc-300 dark:hover:border-zinc-700"
              }`}
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 mb-1">
                <UploadCloud className="h-5 w-5" />
              </div>
              <span className="text-sm font-medium text-foreground">
                Klik untuk pilih file
              </span>
              <span className="text-xs text-muted-foreground">
                atau seret &amp; lepas (drag &amp; drop) ke area ini
              </span>
              <input
                ref={fileRef}
                type="file"
                accept={ACCEPT}
                className="hidden"
                onChange={(e) => handlePick(e.target.files?.[0] ?? null)}
              />
            </label>
          ) : (
            <div className="flex items-center gap-3 p-3.5 border border-zinc-200 dark:border-zinc-800 rounded-xl bg-zinc-50/60 dark:bg-zinc-900/40">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-200/70 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 shrink-0">
                <FileText className="h-4.5 w-4.5" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-foreground truncate">{file.name}</div>
                <div className="text-xs text-muted-foreground tabular-nums">
                  {(file.size / 1024).toFixed(1)} KB · {file.type || "unknown"}
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => handlePick(null)}
                title="Batal pilih"
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="tags" className="text-xs font-medium text-foreground">
              Tag (opsional, pisahkan dengan koma)
            </Label>
            <Input
              id="tags"
              type="text"
              placeholder="contoh: semester-3, 2026"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
            />
          </div>

          {upload.isPending && (
            <div className="space-y-2 pt-1">
              <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-zinc-900 dark:bg-zinc-100 transition-all"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="text-xs text-muted-foreground flex items-center gap-2">
                <Spinner size="sm" showDots={false} />
                Mengirim + menjalankan RAM-First engine...
              </p>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
              {error}
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <Button
              onClick={handleSubmit}
              disabled={!file || upload.isPending}
              className="bg-zinc-900 text-zinc-50 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              {upload.isPending ? "Memproses..." : "Unggah & Klasifikasi"}
            </Button>
            <Button
              variant="outline"
              onClick={() => navigate("/dokumen")}
              disabled={upload.isPending}
            >
              Batal
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* ── Antrian dokumen PERLU_TINJAUAN ─────────────────────────────── */}
      <ReviewQueueSection />
    </div>
  )
}

function ReviewQueueSection() {
  const queueQ = useReviewQueue()
  const labelsQ = useLabels()
  const items = queueQ.data?.items ?? []

  return (
    <Card className="border-zinc-200/80 dark:border-zinc-800">
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
            <FileWarning className="h-4 w-4" />
          </div>
          <CardTitle className="text-sm font-semibold text-foreground">Perlu Tinjauan</CardTitle>
          {items.length > 0 && (
            <Badge
              variant="secondary"
              className="text-[10px] bg-zinc-200 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200 tabular-nums"
            >
              {items.length}
            </Badge>
          )}
        </div>
        <CardDescription>
          Dokumen dengan akurasi di bawah ambang. Pilih label yang sesuai,
          maka dokumen akan pindah ke halaman Dokumen.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {queueQ.isLoading ? (
          <div className="py-6 flex justify-center">
            <Spinner size="sm" showDots={false} label="Memuat antrian..." />
          </div>
        ) : items.length === 0 ? (
          <p className="text-xs text-muted-foreground py-4 text-center">
            Antrian kosong — semua dokumen sudah terklasifikasi.
          </p>
        ) : (
          <ul className="divide-y divide-zinc-200/80 dark:divide-zinc-800">
            {items.map((doc) => (
              <ReviewItem key={doc.id} doc={doc} labels={labelsQ.data ?? []} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

function ReviewItem({
  doc,
  labels,
}: {
  doc: DokumenOut
  labels: { id_label: number; nama_label: string }[]
}) {
  const initialLabelId = doc.id_label_final ? String(doc.id_label_final) : ""
  const [labelId, setLabelId] = useState(initialLabelId)
  const confirm = useKonfirmasiLabel()
  const downloadQ = useDownloadUrl(doc.id)

  const handleConfirm = async () => {
    if (!labelId) return
    await confirm.mutateAsync({
      id: doc.id,
      id_label_final: Number(labelId),
    })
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

  const confidence = doc.ocr_akurasi ?? 0
  const confidencePct = `${(confidence * 100).toFixed(0)}%`

  return (
    <li className="py-3.5 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className="text-sm font-medium text-foreground truncate"
              title={doc.nama_file_asli}
            >
              {doc.nama_file_asli}
            </span>
            <Badge
              variant="outline"
              className="text-[10px] border-amber-200 text-amber-800 bg-amber-50/60 dark:border-amber-800/60 dark:text-amber-300 dark:bg-amber-950/30"
            >
              Akurasi {confidencePct}
            </Badge>
            {doc.label_prediksi_nama && (
              <Badge variant="secondary" className="text-[10px]">
                Prediksi: {doc.label_prediksi_nama}
              </Badge>
            )}
            {doc.sumber_upload === "EXTENSION" && (
              <Badge variant="outline" className="text-[10px]">
                Ekstensi
              </Badge>
            )}
          </div>
          <div className="mt-1 text-xs text-muted-foreground tabular-nums">
            {(doc.ukuran_byte / 1024).toFixed(1)} KB · {doc.tipe_file} · upload{" "}
            {new Date(doc.waktu_upload).toLocaleString("id-ID")}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <Button
            variant="ghost"
            size="icon"
            onClick={handlePreview}
            title="Pratinjau di tab baru"
            disabled={downloadQ.isFetching}
          >
            <ExternalLink className="h-4 w-4" />
          </Button>

          <select
            value={labelId}
            onChange={(e) => setLabelId(e.target.value)}
            className="h-9 px-3 text-sm rounded-md border border-zinc-200 dark:border-zinc-800 bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-zinc-300 dark:focus:ring-zinc-700"
            disabled={confirm.isPending}
          >
            <option value="">— Pilih label —</option>
            {labels.map((l) => (
              <option key={l.id_label} value={l.id_label}>
                {l.nama_label}
              </option>
            ))}
          </select>

          <Button
            size="sm"
            onClick={handleConfirm}
            disabled={!labelId || confirm.isPending}
            className="bg-zinc-900 text-zinc-50 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            {confirm.isPending ? (
              <Spinner size="sm" showDots={false} />
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4 mr-1.5" />
                Konfirmasi
              </>
            )}
          </Button>
        </div>
      </div>
    </li>
  )
}
