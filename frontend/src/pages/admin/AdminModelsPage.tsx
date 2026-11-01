import { useRef, useState } from "react"
import { Upload, Brain, FileCode2, AlertTriangle, RotateCw, Copy } from "lucide-react"
import { PageHeader } from "@/components/PageHeader"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Spinner } from "@/components/Spinner"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useModelStatus, useUploadModel } from "@/api/hooks"
import { formatBytes, formatDateTime } from "@/lib/format"

export default function AdminModelsPage() {
  const statusQ = useModelStatus()
  const uploadM = useUploadModel()
  const onnxRef = useRef<HTMLInputElement | null>(null)
  const onnxDataRef = useRef<HTMLInputElement | null>(null)
  const [onnxFile, setOnnxFile] = useState<File | null>(null)
  const [onnxDataFile, setOnnxDataFile] = useState<File | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [progress, setProgress] = useState(0)
  const [resultMsg, setResultMsg] = useState<string | null>(null)

  const triggerUpload = () => {
    if (!onnxFile && !onnxDataFile) {
      window.alert("Pilih minimal satu file (.onnx atau .onnx.data).")
      return
    }
    setConfirmOpen(true)
  }

  const doUpload = () => {
    setConfirmOpen(false)
    setProgress(0)
    setResultMsg(null)
    uploadM.mutate(
      {
        files: { onnx: onnxFile ?? undefined, onnxData: onnxDataFile ?? undefined },
        onUploadProgress: (e) => {
          if (e.total) setProgress(Math.round((e.loaded / e.total) * 100))
        },
      },
      {
        onSuccess: (res) => {
          const parts = Object.entries(res.files).map(
            ([name, info]) => `${name} (${formatBytes(info.size_bytes)})`,
          )
          setResultMsg(`Berhasil: ${parts.join(", ")}. Classifier sudah di-reset.`)
          setOnnxFile(null)
          setOnnxDataFile(null)
          if (onnxRef.current) onnxRef.current.value = ""
          if (onnxDataRef.current) onnxDataRef.current.value = ""
          setProgress(100)
        },
        onError: (err) => {
          setProgress(0)
          setResultMsg(null)
          const msg =
            (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
            err.message
          window.alert(`Upload gagal: ${msg}`)
        },
      },
    )
  }

  const files = statusQ.data?.files ?? []

  return (
    <div className="p-6 space-y-6">
      <PageHeader
        title="Model Upload"
        description="Update file model.onnx dan/atau model.onnx.data. Classifier di-reload otomatis."
        icon={Brain}
      />

      <Card>
        <CardHeader>
          <CardTitle>Status Saat Ini</CardTitle>
          <CardDescription>
            Diambil dari folder models/ di backend. Session classifier:{" "}
            {statusQ.data ? (
              statusQ.data.session_loaded ? (
                <Badge variant="secondary" className="ml-1 text-[10px]">loaded</Badge>
              ) : (
                <Badge variant="outline" className="ml-1 text-[10px]">belum load</Badge>
              )
            ) : (
              <Spinner size="sm" showDots={false} className="inline ml-1" />
            )}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {statusQ.isLoading ? (
            <Spinner size="md" />
          ) : (
            <div className="space-y-2">
              {files.map((f) => (
                <div
                  key={f.filename}
                  className="flex items-center justify-between gap-3 p-2.5 border rounded-md"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <FileCode2 className="h-4 w-4 text-muted-foreground shrink-0" />
                    <code className="text-xs font-medium">{f.filename}</code>
                    {!f.exists && (
                      <Badge variant="outline" className="text-[10px]">
                        tidak ada
                      </Badge>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground text-right shrink-0">
                    {f.exists ? (
                      <>
                        {formatBytes(f.size_bytes)}
                        <span className="mx-2">·</span>
                        {formatDateTime(f.mtime)}
                      </>
                    ) : (
                      "—"
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Upload File Baru</CardTitle>
          <CardDescription>
            Pilih satu atau kedua file. Backend streaming-chunked 8 MB + atomic swap — file besar
            aman walau koneksi putus.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <FilePicker
            label="model.onnx"
            accept=".onnx"
            file={onnxFile}
            onFile={setOnnxFile}
            inputRef={onnxRef}
          />
          <FilePicker
            label="model.onnx.data (opsional)"
            accept=".onnx,.onnx.data,.data"
            file={onnxDataFile}
            onFile={setOnnxDataFile}
            inputRef={onnxDataRef}
            hint="Ekstensi sebenarnya adalah .onnx.data. Beberapa browser mungkin menampilkan file tanpa ekstensi."
          />

          {uploadM.isPending && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <RotateCw className="h-3 w-3 animate-spin" />
                  Mengupload... {progress}%
                </span>
                <span className="text-muted-foreground">
                  {formatBytes(uploadM.variables?.files.onnx?.size ?? 0)}
                  {uploadM.variables?.files.onnxData
                    ? ` + ${formatBytes(uploadM.variables.files.onnxData.size)}`
                    : ""}
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-primary transition-[width] duration-200"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {resultMsg && (
            <div className="text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-900/40 rounded-md px-3 py-2">
              {resultMsg}
            </div>
          )}

          <div className="flex items-center justify-between gap-3 flex-wrap pt-2 border-t">
            <div className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
              <AlertTriangle className="h-3.5 w-3.5" />
              Classifier akan di-reset setelah upload. Request klasifikasi berikutnya pakai model baru.
            </div>
            <div className="flex gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setOnnxFile(null)
                  setOnnxDataFile(null)
                  setResultMsg(null)
                  if (onnxRef.current) onnxRef.current.value = ""
                  if (onnxDataRef.current) onnxDataRef.current.value = ""
                }}
              >
                Reset
              </Button>
              <Button onClick={triggerUpload} disabled={uploadM.isPending}>
                <Upload className="h-3.5 w-3.5 mr-1" />
                Upload & Reload
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Konfirmasi Upload Model</DialogTitle>
            <DialogDescription>
              File baru akan menimpa file model yang sedang dipakai. Classifier session akan di-reset.
              Request klasifikasi berikutnya akan me-load model baru dari disk.
            </DialogDescription>
          </DialogHeader>
          <ul className="text-sm space-y-1">
            {onnxFile && (
              <li className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <FileCode2 className="h-3.5 w-3.5" />
                  <code className="text-xs">{onnxFile.name}</code>
                </span>
                <span className="text-xs text-muted-foreground">{formatBytes(onnxFile.size)}</span>
              </li>
            )}
            {onnxDataFile && (
              <li className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <FileCode2 className="h-3.5 w-3.5" />
                  <code className="text-xs">{onnxDataFile.name}</code>
                </span>
                <span className="text-xs text-muted-foreground">
                  {formatBytes(onnxDataFile.size)}
                </span>
              </li>
            )}
          </ul>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmOpen(false)}>
              Batal
            </Button>
            <Button onClick={doUpload}>Lanjutkan Upload</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {resultMsg && (
        <div className="text-[11px] text-muted-foreground flex items-center gap-1">
          <Copy className="h-3 w-3" />
          Refresh halaman ini untuk lihat status file yang baru.
        </div>
      )}
    </div>
  )
}

function FilePicker({
  label,
  accept,
  file,
  onFile,
  inputRef,
  hint,
}: {
  label: string
  accept: string
  file: File | null
  onFile: (f: File | null) => void
  inputRef: React.RefObject<HTMLInputElement | null>
  hint?: string
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-medium">{label}</label>
      <div className="flex items-center gap-2">
        <Input
          ref={inputRef}
          type="file"
          accept={accept}
          onChange={(e) => onFile(e.target.files?.[0] ?? null)}
          className="h-9 text-xs cursor-pointer file:text-xs file:bg-primary file:text-primary-foreground file:border-0 file:rounded file:px-2 file:py-1 file:mr-2 file:cursor-pointer"
        />
        {file && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <code className="text-xs">{file.name}</code>
            <span>{formatBytes(file.size)}</span>
            <button
              type="button"
              onClick={() => {
                onFile(null)
                if (inputRef.current) inputRef.current.value = ""
              }}
              className="text-primary hover:underline"
            >
              batal
            </button>
          </div>
        )}
      </div>
      {hint && <p className="text-[10px] text-muted-foreground">{hint}</p>}
    </div>
  )
}
