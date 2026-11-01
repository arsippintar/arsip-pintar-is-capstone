import { useState } from "react"
import { Link, useParams } from "react-router-dom"
import { ArrowLeft, Download, ExternalLink, Pencil } from "lucide-react"
import { PageHeader } from "@/components/PageHeader"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/Spinner"
import { DocumentPreview } from "@/components/dokumen/DocumentPreview"
import { api } from "@/api/client"
import { BACKEND_CONFIG } from "@/api/config"
import { useDokumen, useDownloadUrl } from "@/api/hooks"
import { AxiosError } from "axios"

/**
 * Halaman pratinjau dokumen — view-only. Dibuka ketika user klik
 * baris di tabel daftar dokumen. Dari sini user bisa masuk ke
 * halaman detail (edit metadata) lewat tombol "Lihat Detail".
 */
export default function DokumenViewPage() {
  const { id } = useParams<{ id: string }>()
  const docQ = useDokumen(id ?? null)
  const downloadQ = useDownloadUrl(id ?? null)

  // PENTING: semua useState HARUS dipanggil sebelum early return apapun.
  // Lihat Rules of Hooks — urutan hook antar render harus konsisten.
  const [downloading, setDownloading] = useState(false)
  const [downloadError, setDownloadError] = useState<string | null>(null)

  if (docQ.isLoading) {
    return (
      <div className="flex justify-center py-10">
        <Spinner size="md" label="Memuat..." />
      </div>
    )
  }

  if (!docQ.data) {
    return (
      <div className="space-y-3">
        <Button variant="ghost" render={<Link to="/dokumen" />}>
          <ArrowLeft className="h-4 w-4 mr-2" /> Kembali
        </Button>
        <p className="text-sm text-muted-foreground">Dokumen tidak ditemukan.</p>
      </div>
    )
  }

  const doc = docQ.data

  // URL presigned MinIO untuk aksi "Preview" (buka di tab baru). Berbeda
  // dari `handleDownload` yang mengalir lewat API BE — preview langsung
  // ke MinIO agar browser bisa render PDF viewer / image native lebih
  // ringan dan cepat.
  const previewUrl = downloadQ.data?.url

  const openPreview = () => {
    if (previewUrl) {
      window.open(previewUrl, "_blank", "noopener,noreferrer")
    } else {
      downloadQ.refetch().then((res) => {
        if (res.data?.url) window.open(res.data.url, "_blank", "noopener,noreferrer")
      })
    }
  }

  // Download lewat endpoint BE `/raw` (autentikasi Bearer), bungkus
  // jadi blob URL lalu trigger <a download>. Tidak pernah membuka tab
  // ke URL MinIO — file sepenuhnya mengalir lewat API kita.
  const handleDownload = async () => {
    setDownloadError(null)
    setDownloading(true)
    try {
      const res = await api.get<Blob>(
        `${BACKEND_CONFIG.paths.dokumen.item(doc.id)}/raw`,
        { responseType: "blob", timeout: 5 * 60_000 },
      )
      // Pakai Content-Type dari response; fallback ke tipe metadata DB.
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
      // Tunda revoke sebentar agar browser sempat mulai unduh.
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (err) {
      let msg = "Gagal mengunduh file."
      if (err instanceof AxiosError) {
        msg =
          (err.response?.data as { detail?: string } | undefined)?.detail ||
          err.message ||
          msg
      } else if (err instanceof Error) {
        msg = err.message
      }
      setDownloadError(msg)
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Button
          variant="ghost"
          size="lg"
          render={<Link to="/dokumen" />}
          className="self-start"
        >
          <ArrowLeft className="h-4 w-4 mr-2" /> Kembali ke daftar
        </Button>
        <Button
          variant="outline"
          size="lg"
          render={<Link to={`/dokumen/${doc.id}`} />}
          className="gap-1.5"
        >
          <Pencil className="h-4 w-4 mr-1.5" />
          Lihat Detail
        </Button>
      </div>

      <PageHeader
        title="Pratinjau Dokumen"
        subtitle={`Nama file asli: ${doc.nama_file_asli}`}
      />

      {/* ── Pratinjau inline ─────────────────────────────────────── */}
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <CardTitle className="text-sm font-medium">Pratinjau</CardTitle>
              <CardDescription className="truncate">
                {doc.tipe_file} · {(doc.ukuran_byte / 1024).toFixed(1)} KB · upload{" "}
                {new Date(doc.waktu_upload).toLocaleString("id-ID")}
              </CardDescription>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                size="lg"
                variant="outline"
                onClick={openPreview}
                disabled={downloadQ.isFetching && !previewUrl}
                className="gap-1.5"
                title="Buka file asli di tab baru"
              >
                <ExternalLink className="h-4 w-4 mr-1.5" />
                Preview
              </Button>
              <Button
                size="lg"
                variant="outline"
                onClick={handleDownload}
                disabled={downloading}
                className="gap-1.5"
              >
                <Download className="h-4 w-4 mr-1.5" />
                {downloading ? "Mengunduh..." : "Unduh"}
              </Button>
            </div>
          </div>
          {downloadError && (
            <p className="mt-2 text-xs text-red-600 dark:text-red-400">
              {downloadError}
            </p>
          )}
        </CardHeader>
        <CardContent>
          <DocumentPreview
            documentId={doc.id}
            mimeOrExt={doc.tipe_file}
            fileName={doc.nama_file_asli}
          />
        </CardContent>
      </Card>

    </div>
  )
}
