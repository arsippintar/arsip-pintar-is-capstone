import { useState, useEffect } from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import { ArrowLeft, Download, ExternalLink, Save, Trash2 } from "lucide-react"
import { PageHeader } from "@/components/PageHeader"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Spinner } from "@/components/Spinner"
import { DocumentPreview } from "@/components/dokumen/DocumentPreview"
import {
  useDokumen,
  useLabels,
  useEditDokumen,
  useDeleteDokumen,
  useDownloadUrl,
  useKlasifikasiRincian,
} from "@/api/hooks"
import { api } from "@/api/client"
import { BACKEND_CONFIG } from "@/api/config"
import { AxiosError } from "axios"

export default function DokumenDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const docQ = useDokumen(id ?? null)
  const labelsQ = useLabels()
  const downloadQ = useDownloadUrl(id ?? null)
  const rincianQ = useKlasifikasiRincian(id)
  const editMut = useEditDokumen()
  const deleteMut = useDeleteDokumen()

  const [name, setName] = useState("")
  const [labelId, setLabelId] = useState("")
  const [tagsText, setTagsText] = useState("")
  const [downloading, setDownloading] = useState(false)
  const [downloadError, setDownloadError] = useState<string | null>(null)

  // Sinkronkan form saat data dari server tiba atau berganti dokumen.
  useEffect(() => {
    if (docQ.data) {
      setName(docQ.data.nama_file_sistem)
      // id_label_final nullable untuk PERLU_TINJAUAN. Default ke label
      // prediksi supaya dropdown tidak kosong saat pertama dibuka.
      setLabelId(
        docQ.data.id_label_final != null
          ? String(docQ.data.id_label_final)
          : "",
      )
      setTagsText(docQ.data.tags.join(", "))
    }
  }, [docQ.data?.id])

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

  const handleSave = async () => {
    await editMut.mutateAsync({
      id: doc.id,
      payload: {
        nama_file_sistem: name,
        // LabelId bisa kosong untuk dokumen PERLU_TINJAUAN yang belum
        // punya label — backend akan reject null di sini, jadi wajib pilih.
        id_label_final: labelId ? Number(labelId) : doc.id_label_final ?? undefined,
        tags: tagsText.split(",").map((t) => t.trim()).filter(Boolean),
      },
    })
  }

  const handleDelete = async () => {
    if (window.confirm(`Hapus permanen dokumen "${doc.nama_file_sistem}"?`)) {
      await deleteMut.mutateAsync(doc.id)
      navigate("/dokumen", { replace: true })
    }
  }

  // Presigned URL MinIO untuk aksi Preview (buka di tab baru). Berbeda
  // dari Unduh yang mengalir lewat API BE — Preview langsung ke MinIO
  // supaya browser bisa render native viewer lebih cepat.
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

  // Unduh lewat endpoint BE `/raw` (Bearer auth), bungkus jadi blob URL
  // lalu trigger <a download>. Tidak pernah expose URL MinIO ke user.
  const handleDownload = async () => {
    setDownloadError(null)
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
      <Button variant="ghost" render={<Link to="/dokumen" />} className="self-start">
        <ArrowLeft className="h-4 w-4 mr-2" /> Kembali ke daftar
      </Button>

      <PageHeader
        title="Detail Dokumen"
        subtitle={`Nama file asli: ${doc.nama_file_asli}`}
      />

      {/* ── Ringkasan / tag ──────────────────────────────────────── */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Ringkasan</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {doc.label_nama ? (
              <Badge variant="secondary">{doc.label_nama}</Badge>
            ) : doc.label_prediksi_nama ? (
              <Badge variant="outline" className="border-orange-200 text-orange-800">
                Prediksi: {doc.label_prediksi_nama}
              </Badge>
            ) : null}
            {doc.sumber_upload === "EXTENSION" && (
              <Badge variant="outline">Upload via Ekstensi</Badge>
            )}
            {doc.ocr_akurasi !== null && (
              <Badge variant="outline">
                Akurasi {(doc.ocr_akurasi * 100).toFixed(0)}%
              </Badge>
            )}
            {doc.tags.map((t) => (
              <Badge key={t} variant="outline" className="text-[10px]">
                #{t}
              </Badge>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* ── Jejak klasifikasi keyword ────────────────────────────── */}
      {rincianQ.data && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">
              Detail Klasifikasi Keyword
            </CardTitle>
            <CardDescription>
              Kategori dipilih dari persentase keyword yang ditemukan pada teks OCR.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">
                {rincianQ.data.kategori_terpilih ?? "—"}
              </Badge>
              <Badge variant="outline">
                {rincianQ.data.persen_kecocokan.toFixed(0)}% keyword cocok
              </Badge>
            </div>
            {rincianQ.data.keyword_cocok.length > 0 && (
              <div>
                <p className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                  Keyword yang ditemukan
                </p>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {rincianQ.data.keyword_cocok.map((kw) => (
                    <Badge key={kw} variant="outline" className="text-[10px]">
                      {kw}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
            {rincianQ.data.rincian_kategori.length > 0 && (
              <ul className="space-y-1.5">
                {rincianQ.data.rincian_kategori.map((s) => (
                  <li key={s.nama} className="space-y-1">
                    <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-300">
                      <span>{s.nama}</span>
                      <span className="font-mono">
                        {s.persen}% ({s.keyword_cocok.length}/{s.total_keyword})
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                      <div
                        className="h-full bg-primary"
                        style={{ width: `${Math.min(100, s.persen)}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}


      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Edit Metadata</CardTitle>
          <CardDescription>
            Nama tampilan, label, dan tag bisa diubah tanpa upload ulang.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="name">Nama tampilan</Label>
            <Input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={255}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="label">Label</Label>
            <select
              id="label"
              value={labelId}
              onChange={(e) => setLabelId(e.target.value)}
              className="h-9 px-3 text-sm rounded-md border bg-background w-full"
            >
              {labelsQ.data?.map((l) => (
                <option key={l.id_label} value={l.id_label}>
                  {l.nama_label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="tags">Tag (pisah koma)</Label>
            <Input
              id="tags"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
            />
          </div>
          <div className="flex gap-2">
            <Button onClick={handleSave} disabled={editMut.isPending}>
              <Save className="h-4 w-4 mr-2" />
              {editMut.isPending ? "Menyimpan..." : "Simpan"}
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleteMut.isPending}>
              <Trash2 className="h-4 w-4 mr-2" />
              Hapus
            </Button>
          </div>
        </CardContent>
      </Card>
      {/* ── Pratinjau dokumen inline ─────────────────────────────── */}
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <CardTitle className="text-sm font-medium">Pratinjau Dokumen</CardTitle>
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
            onDownload={handleDownload}
            onOpenNewTab={openPreview}
          />
        </CardContent>
      </Card>

    </div>
  )
}
