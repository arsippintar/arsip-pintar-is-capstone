import { useState } from "react"
import { Copy, KeyRound, Trash2, Plus, Check, Download, Info, AlertTriangle } from "lucide-react"
import { PageHeader } from "@/components/PageHeader"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Spinner } from "@/components/Spinner"
import {
  useApiKeys,
  useCreateApiKey,
  useRevokeApiKey,
} from "@/api/hooks"

export default function ApiKeyPage() {
  const list = useApiKeys()
  const create = useCreateApiKey()
  const revoke = useRevokeApiKey()

  const extensionDownloadUrl =
  import.meta.env.VITE_EXTENSION_DOWNLOAD_URL ||
  "https://github.com/arsippintar/arsip-pintar-is-capstone/releases/latest/download/arsip-pintar-extension.zip";

  // Key baru ditampilkan SEKALI di sini, lalu user harus menyalin sendiri.
  const [newlyCreated, setNewlyCreated] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const handleCreate = async () => {
    const res = await create.mutateAsync()
    setNewlyCreated(res.plain_key)
    setCopied(false)
  }

  const handleCopy = async () => {
    if (!newlyCreated) return
    await navigator.clipboard.writeText(newlyCreated)
    setCopied(true)
  }

  // Hitung hanya key yang aktif
  const activeKeysCount = list.data?.filter((k) => k.is_active).length ?? 0

  return (
    <div className="space-y-4">
      <PageHeader
        title="Kunci API & Ekstensi Browser"
        subtitle="Digunakan oleh ekstensi browser untuk otomatis unggah dokumen. Setiap kunci hanya ditampilkan sekali saat dibuat."
        icon={KeyRound}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Kolom Kiri: Generate & List API Key */}
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium">Buat Kunci API Baru</CardTitle>
              <CardDescription>
                Kunci dipakai oleh ekstensi. Setelah ditutup, kunci tidak bisa dilihat lagi — buat ulang kalau hilang.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button onClick={handleCreate} disabled={create.isPending}>
                <Plus className="h-4 w-4 mr-2" />
                {create.isPending ? "Membuat..." : "Buat Kunci API"}
              </Button>
              {newlyCreated && (
                <div className="rounded-md border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-900 p-3 space-y-2">
                  <div className="text-xs font-medium text-amber-900 dark:text-amber-300">
                    Kunci baru (tidak akan ditampilkan lagi):
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 text-xs font-mono break-all p-2 bg-white dark:bg-zinc-900 rounded border">
                      {newlyCreated}
                    </code>
                    <Button size="sm" variant="outline" onClick={handleCopy}>
                      {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                      {copied ? "Tersalin" : "Salin"}
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium">Kunci Aktif</CardTitle>
              <CardDescription>
                {activeKeysCount} Kunci aktif terdaftar.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {list.isLoading && (
                <div className="py-6 flex justify-center">
                  <Spinner size="md" label="Memuat..." />
                </div>
              )}

              {!list.isLoading && (list.data?.length ?? 0) === 0 && (
                <p className="text-xs text-muted-foreground py-4 text-center">
                  Belum ada Kunci API.
                </p>
              )}

              {list.data?.map((k) => (
                <div key={k.id_api_key} className="flex items-center gap-3 p-3 border rounded-lg">
                  <KeyRound className="h-4 w-4 text-muted-foreground shrink-0" />
                  <div className="flex-1 text-sm">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">Kunci </span>
                      {k.is_active ? (
                        <Badge variant="secondary">Aktif</Badge>
                      ) : (
                        <Badge variant="outline">Non-aktif</Badge>
                      )}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      Dibuat {new Date(k.created_at).toLocaleString("id-ID")}
                      {k.last_used_at && (
                        <> · terakhir dipakai {new Date(k.last_used_at).toLocaleString("id-ID")}</>
                      )}
                    </div>
                  </div>
                  {k.is_active && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-red-600 hover:text-red-700"
                      disabled={revoke.isPending}
                      onClick={async () => {
                        if (window.confirm(`Cabut kunci #${k.id_api_key}?`)) {
                          await revoke.mutateAsync(k.id_api_key)
                        }
                      }}
                      title="Cabut"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        {/* Kolom Kanan: Panduan Instalasi */}
        <div className="space-y-4">
          <Card className="h-full">
            <CardHeader>
              <CardTitle className="text-sm font-medium">Panduan & Instalasi Ekstensi</CardTitle>
              <CardDescription>
                Unduh ekstensi browser dan ikuti langkah-langkah di bawah untuk menghubungkannya dengan akun Anda.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-3">
                <Button 
                  variant="default" 
                  className="flex flex-row items-center justify-center gap-2 px-4 py-2 h-auto"
                  onClick={() => {
                    window.open(extensionDownloadUrl, "_blank", "noopener,noreferrer");
                  }}
                >
                  <Download className="h-4 w-4" />
                  <span>Unduh Ekstensi</span>
                </Button>
                
                {/* <Button 
                  variant="outline"
                  className="flex flex-row items-center justify-center gap-2 px-4 py-2 h-auto"
                  // onClick={() => window.open("/Panduan_Instalasi.pdf", "_blank")}
                  onClick={() => {
                    const link = document.createElement("a");
                    link.href = "/public/arsip-pintar-extension.zip";
                    link.download = "ArsipPintarExtension.zip";
                    link.click();
                  }}
                >
                  <FileText className="h-4 w-4" />
                  <span>Panduan PDF</span>
                </Button> */}
              </div>
              
              <div className="rounded-md bg-muted/50 p-4 border border-border/50">
                <h4 className="text-sm font-semibold mb-3 flex items-center gap-2">
                  <Info className="h-4 w-4 text-blue-500" /> Cara Instalasi di Chrome / Edge
                </h4>
                <ol className="text-sm space-y-2 list-decimal list-inside text-muted-foreground">
                  <li>Unduh file ekstensi (zip) melalui tombol di atas, lalu <strong>ekstrak</strong> file tersebut ke sebuah folder.</li>
                  <li>Buka browser Anda dan akses halaman ekstensi dengan mengetik <code className="bg-background px-1.5 py-0.5 rounded border border-border/50">chrome://extensions/</code> di *address bar*.</li>
                  <li>Aktifkan <strong>Developer mode</strong> (Mode Pengembang) yang berada di pojok kanan atas halaman.</li>
                  <li>Klik tombol <strong>Load unpacked</strong> (Muat yang belum dikemas) di bagian kiri atas.</li>
                  <li>Pilih folder hasil ekstrak ekstensi yang sudah Anda siapkan di langkah 1.</li>
                  <li>Buka pop-up ekstensi Arsip Pintar dari menu ekstensi browser, lalu <strong>masukkan kunci API</strong> yang telah Anda buat di sebelah kiri.</li>
                  {/* <li>Note: Versi terbarui dari extension ialah 1.0.10</li> */}
                </ol>
              </div>
              <div className="mt-3 rounded-lg bg-amber-500/10 border border-amber-500/20 p-3 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5">
                <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="leading-relaxed">
                  <strong className="font-semibold text-amber-900 dark:text-amber-200 mr-1">
                    Penting:
                  </strong>
                  Simpan dan ekstrak folder ekstensi di lokasi yang aman (misalnya{" "}
                  <code className="bg-background/80 px-1 py-0.5 rounded border border-amber-500/20 font-mono text-[11px]">
                    Documents/Extensions
                  </code>
                  ). <strong>Jangan menghapus atau memindahkan folder tersebut</strong> setelah dipasang, karena browser membutuhkan berkas asli untuk menjalankan ekstensi secara terus-menerus.
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}