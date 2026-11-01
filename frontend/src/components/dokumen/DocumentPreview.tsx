/**
 * DocumentPreview — pratinjau dokumen inline.
 *
 * Strategi rendering:
 *  - File di-fetch lewat endpoint BE `/dokumen/{id}/raw` dengan Bearer
 *    header (axios interceptor). Hasil response adalah Blob yang kita
 *    bungkus jadi blob URL via `URL.createObjectURL`.
 *  - Blob URL = same-origin, sehingga browser tidak memblokir render
 *    PDF/image lintas host (cross-origin MinIO presigned sering di-block
 *    oleh Chrome karena kebijakan CORP/CORS dokumen).
 *  - PDF    → <iframe src={blobUrl}> (PDF viewer native browser).
 *  - Image  → <img src={blobUrl}>.
 *  - Text   → <iframe src={blobUrl}> (browser render teks).
 *  - Lainnya → fallback + tombol unduh.
 *
 * Catatan:
 *  - Blob URL di-revoke saat komponen unmount atau URL berganti supaya
 *    tidak bocor memory.
 *  - Hook ini expose `download` lewat Blob (save via <a download>) agar
 *    user bisa unduh tanpa presigned URL.
 */

import { useEffect, useMemo, useState } from "react"
import { Download, ExternalLink, FileWarning, Image as ImageIcon, Maximize2 } from "lucide-react"
import { Spinner } from "@/components/Spinner"
import { Button } from "@/components/ui/button"
import { api } from "@/api/client"
import { BACKEND_CONFIG } from "@/api/config"
import { AxiosError } from "axios"

type Props = {
  /** ID dokumen; dipakai untuk fetch blob lewat endpoint /raw. */
  documentId: string | undefined
  /** MIME type / ekstensi file (mis. "application/pdf", "image/png"). */
  mimeOrExt: string | undefined
  /** Nama file untuk label fallback. */
  fileName: string
  /** Tinggi kontainer pratinjau (default ~70vh). */
  height?: string
  /** Dipanggil saat user klik tombol unduh. */
  onDownload?: () => void
  /** Dipanggil saat user klik buka di tab baru. */
  onOpenNewTab?: () => void
}

function classify(mimeOrExt: string | undefined): "pdf" | "image" | "text" | "unknown" {
  if (!mimeOrExt) return "unknown"
  const v = mimeOrExt.toLowerCase()
  if (v === "application/pdf" || v.endsWith(".pdf")) return "pdf"
  if (v.startsWith("image/") || /\.(png|jpe?g|gif|webp|bmp|svg)$/.test(v)) return "image"
  if (v.startsWith("text/") || /\.(txt|md|csv|json|log)$/.test(v)) return "text"
  return "unknown"
}

export function DocumentPreview({
  documentId,
  mimeOrExt,
  fileName,
  height = "70vh",
  onDownload,
  onOpenNewTab,
}: Props) {
  const kind = useMemo(() => classify(mimeOrExt), [mimeOrExt])
  const [blobUrl, setBlobUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Fetch file → blob URL setiap kali documentId / mime berganti.
  useEffect(() => {
    if (!documentId) return
    // Untuk unknown, skip fetch — fallback tampilkan pesan "pratinjau tidak tersedia".
    if (kind === "unknown") {
      setBlobUrl(null)
      setLoading(false)
      setError(null)
      return
    }

    let cancelled = false
    setLoading(true)
    setError(null)

    api
      .get<Blob>(
        `${BACKEND_CONFIG.paths.dokumen.item(documentId)}/raw`,
        { responseType: "blob", timeout: 60_000 },
      )
      .then((res) => {
        if (cancelled) return
        const blob = res.data
        // Pakai tipe dari response header kalau tersedia — lebih akurat
        // daripada mimeOrExt dari metadata DB (yang kadang "application/octet-stream").
        const ct =
          (res.headers["content-type"] as string | undefined) ||
          blob.type ||
          mimeOrExt ||
          "application/octet-stream"
        const typed = ct.startsWith("application/octet-stream") && mimeOrExt
          ? mimeOrExt
          : ct
        const finalBlob = typed ? blob.slice(0, blob.size, typed) : blob
        const url = URL.createObjectURL(finalBlob)
        setBlobUrl(url)
        setLoading(false)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        let msg = "Gagal memuat pratinjau."
        if (err instanceof AxiosError) {
          msg =
            (err.response?.data as { detail?: string } | undefined)?.detail ||
            err.message ||
            msg
        } else if (err instanceof Error) {
          msg = err.message
        }
        setError(msg)
        setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [documentId, kind, mimeOrExt])

  // Revoke blob URL saat unmount atau saat URL berganti.
  useEffect(() => {
    return () => {
      if (blobUrl) URL.revokeObjectURL(blobUrl)
    }
  }, [blobUrl])

  if (kind === "unknown") {
    return (
      <div className="space-y-2">
        <div
          className="flex flex-col items-center justify-center rounded-lg border bg-muted/30 gap-3 p-6 text-center"
          style={{ height }}
        >
          <FileWarning className="h-10 w-10 text-muted-foreground" />
          <div className="space-y-1">
            <p className="text-sm font-medium">Pratinjau tidak tersedia</p>
            <p className="text-xs text-muted-foreground max-w-sm">
              Tipe file <span className="font-mono">{mimeOrExt || "—"}</span>{" "}
              tidak didukung untuk pratinjau inline. Unduh untuk membuka di
              aplikasi asal.
            </p>
          </div>
          {onDownload && (
            <Button size="sm" onClick={onDownload} className="gap-1.5">
              <Download className="h-3.5 w-3.5" /> Unduh File
            </Button>
          )}
        </div>
      </div>
    )
  }

  if (loading) {
    return (
      <div
        className="flex items-center justify-center rounded-lg border bg-muted/30"
        style={{ height }}
      >
        <Spinner size="md" label="Memuat pratinjau..." />
      </div>
    )
  }

  if (error || !blobUrl) {
    return (
      <div
        className="flex flex-col items-center justify-center rounded-lg border bg-muted/30 gap-3 p-6 text-center"
        style={{ height }}
      >
        <FileWarning className="h-10 w-10 text-red-500" />
        <div className="space-y-1">
          <p className="text-sm font-medium">Gagal memuat pratinjau</p>
          <p className="text-xs text-muted-foreground max-w-sm">
            {error ?? "File tidak tersedia."}
          </p>
        </div>
        {onDownload && (
          <Button size="sm" onClick={onDownload} className="gap-1.5">
            <Download className="h-3.5 w-3.5" /> Unduh File
          </Button>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-2">
      <div
        className="relative rounded-lg border bg-zinc-100 dark:bg-zinc-900 overflow-hidden"
        style={{ height }}
      >
        {kind === "pdf" && (
          <iframe
            key={blobUrl}
            src={blobUrl}
            title={fileName}
            className="h-full w-full"
          />
        )}

        {kind === "image" && (
          <div className="h-full w-full grid place-items-center bg-zinc-200/50 dark:bg-zinc-950/50">
            <img
              src={blobUrl}
              alt={fileName}
              className="max-h-full max-w-full object-contain"
            />
          </div>
        )}

        {kind === "text" && (
          <iframe
            key={blobUrl}
            src={blobUrl}
            title={fileName}
            className="h-full w-full bg-white text-zinc-900"
          />
        )}
      </div>

      {(onDownload || onOpenNewTab) && (
        <div className="flex items-center justify-end gap-1.5 text-xs">
          {kind === "image" && (
            <span className="inline-flex items-center gap-1 text-muted-foreground mr-auto">
              <ImageIcon className="h-3.5 w-3.5" />
              Pratinjau gambar
            </span>
          )}
          {kind === "pdf" && (
            <span className="inline-flex items-center gap-1 text-muted-foreground mr-auto">
              <Maximize2 className="h-3.5 w-3.5" />
              Pratinjau PDF — gunakan scroll/zoom di dalam frame
            </span>
          )}
          {onOpenNewTab && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onOpenNewTab}
              className="gap-1.5"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Buka di Tab Baru
            </Button>
          )}
          {onDownload && (
            <Button
              variant="outline"
              size="sm"
              onClick={onDownload}
              className="gap-1.5"
            >
              <Download className="h-3.5 w-3.5" />
              Unduh
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
