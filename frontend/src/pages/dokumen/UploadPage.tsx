import { useState, useRef } from "react"
import { useNavigate } from "react-router-dom"
import { UploadCloud, FilePlus2, X, FileWarning, CheckCircle2, ExternalLink } from "lucide-react"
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

const ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.tiff,.tif,application/pdf,image/png,image/jpeg,image/webp,image/tiff"
const MAX_BYTES = 10 * 1024 * 1024 // PRD NFR #1

export default function UploadPage() {
  const navigate = useNavigate()
  const fileRef = useRef<HTMLInputElement | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [tags, setTags] = useState("")
  const [progress, setProgress] = useState(0)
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

  const handleSubmit = async () => {
    if (!file) return
    setError(null)
    setProgress(0)
    try {
      const tagList = tags.split(",").map((t) => t.trim()).filter(Boolean)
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
    <div className="space-y-4">
      <PageHeader
        title="Unggah Dokumen"
        subtitle="File akan diproses di RAM (OCR + IndoBERT) sebelum disimpan ke MinIO."
        icon={FilePlus2}
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Pilih file</CardTitle>
          <CardDescription>
            Format: PDF, PNG, JPG, JPEG, WebP, TIFF. Maks 10 MB.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!file && (
            <label className="border-2 border-dashed rounded-lg p-10 flex flex-col items-center justify-center gap-2 cursor-pointer hover:bg-accent/40 transition-colors">
              <UploadCloud className="h-8 w-8 text-muted-foreground" />
              <span className="text-sm font-medium">Klik untuk pilih file</span>
              <span className="text-xs text-muted-foreground">
                atau drag &amp; drop di sini
              </span>
              <input
                ref={fileRef}
                type="file"
                accept={ACCEPT}
                className="hidden"
                onChange={(e) => handlePick(e.target.files?.[0] ?? null)}
              />
            </label>
          )}

          {file && (
            <div className="flex items-center gap-3 p-3 border rounded-lg">
              <UploadCloud className="h-5 w-5 text-primary shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium truncate">{file.name}</div>
                <div className="text-xs text-muted-foreground">
                  {(file.size / 1024).toFixed(1)} KB · {file.type || "unknown"}
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => handlePick(null)}
                title="Batal pilih"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="tags">Tag (opsional, pisah koma)</Label>
            <Input
              id="tags"
              type="text"
              placeholder="contoh: semester-3, 2026"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
            />
          </div>

          {upload.isPending && (
            <div className="space-y-2">
              <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-primary transition-all"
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
            <div className="rounded-md border border-orange-200 bg-orange-50 px-3 py-2 text-xs text-orange-800 dark:border-orange-900/40 dark:bg-orange-950/30 dark:text-orange-300">
              {error}
            </div>
          )}

          <div className="flex items-center gap-2">
            <Button onClick={handleSubmit} disabled={!file || upload.isPending}>
              {upload.isPending ? "Memproses..." : "Unggah & Klasifikasi"}
            </Button>
            <Button variant="outline" onClick={() => navigate("/dokumen")} disabled={upload.isPending}>
              Batal
            </Button>
            {/* <Badge variant="outline" className="ml-auto text-[10px]">
              RAM-First engine aktif
            </Badge> */}
          </div>
        </CardContent>
      </Card>

      {/* ── Antrian dokumen PERLU_TINJAUAN ─────────────────────────────── */}
      <ReviewQueueSection />
    </div>
  )
}

// ── Antrian PERLU_TINJAUAN ─────────────────────────────────────────────────
function ReviewQueueSection() {
  const queueQ = useReviewQueue()
  const labelsQ = useLabels()
  const items = queueQ.data?.items ?? []

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <FileWarning className="h-4 w-4 text-orange-600" />
          <CardTitle className="text-sm font-medium">Perlu Tinjauan</CardTitle>
          {items.length > 0 && (
            <Badge variant="secondary" className="text-[10px]">
              {items.length}
            </Badge>
          )}
        </div>
        <CardDescription>
          Dokumen dengan akurasi di bawah 60%. Pilih label yang sesuai,
          maka dokumen akan pindah ke halaman Dokumen.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {queueQ.isLoading ? (
          <div className="py-6 flex justify-center">
            <Spinner size="sm" showDots={false} label="Memuat antrian..." />
          </div>
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground py-2">
            Antrian kosong — semua dokumen sudah terklasifikasi.
          </p>
        ) : (
          <ul className="divide-y">
            {items.map((doc) => (
              <ReviewItem
                key={doc.id}
                doc={doc}
                labels={labelsQ.data ?? []}
              />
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
  
  // Ambil presigned download URL identik seperti di DokumenListPage
  const downloadQ = useDownloadUrl(doc.id)

  const handleConfirm = async () => {
    if (!labelId) return
    await confirm.mutateAsync({
      id: doc.id,
      id_label_final: Number(labelId),
    })
  }

  // Buka preview di tab baru persis seperti handlePreview di DokumenListPage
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
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex items-start gap-3 flex-wrap">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-medium truncate" title={doc.nama_file_asli}>
              {doc.nama_file_asli}
            </span>
            <Badge variant="outline" className="text-[10px] border-orange-200 text-orange-800">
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
          <div className="mt-1 text-xs text-muted-foreground">
            {(doc.ukuran_byte / 1024).toFixed(1)} KB · {doc.tipe_file} · upload{" "}
            {new Date(doc.waktu_upload).toLocaleString("id-ID")}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Tombol Preview Pratinjau identik dengan DokumenRow */}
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
            className="h-9 px-3 text-sm rounded-md border bg-background"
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