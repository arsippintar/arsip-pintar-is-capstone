/**
 * UploadToaster — daftar notifikasi upload di kanan bawah.
 *
 * Memantau context `useUploadStore`. Setiap job dirender sebagai kartu
 * kecil dengan progress bar real-time. Setelah job selesai (done/failed),
 * kartu otomatis hilang dalam 4 detik. User juga bisa menutup manual
 * lewat tombol X.
 *
 * Dipasang sekali di <App /> di dalam <UploadProvider>.
 */

import { useEffect, useRef } from "react"
import { CheckCircle2, XCircle, Upload, X, FileText } from "lucide-react"
import { useUploadStore, formatUploadBytes, type UploadJob } from "./UploadProvider"
import { Button } from "@/components/ui/button"

const AUTO_DISMISS_MS = 4_000

export function UploadToaster() {
  const { jobs, dismiss } = useUploadStore()
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())

  // Setiap job yang baru selesai → set timer untuk auto-dismiss.
  useEffect(() => {
    const now = Date.now()
    for (const j of jobs) {
      const settled = j.status === "done" || j.status === "failed"
      if (!settled) continue
      if (timers.current.has(j.id)) continue
      // Kalau job sudah settle lebih dari AUTO_DISMISS_MS yang lalu,
      // langsung hapus tanpa menunggu.
      const elapsed = j.finishedAt ? now - j.finishedAt : 0
      const delay = Math.max(0, AUTO_DISMISS_MS - elapsed)
      const t = setTimeout(() => {
        dismiss(j.id)
        timers.current.delete(j.id)
      }, delay)
      timers.current.set(j.id, t)
    }

    // Bersihkan timer untuk job yang sudah dihapus manual.
    const liveIds = new Set(jobs.map((j) => j.id))
    for (const id of Array.from(timers.current.keys())) {
      if (!liveIds.has(id)) {
        clearTimeout(timers.current.get(id)!)
        timers.current.delete(id)
      }
    }
  }, [jobs, dismiss])

  // Bersihkan semua timer saat unmount.
  useEffect(() => {
    return () => {
      for (const t of timers.current.values()) clearTimeout(t)
      timers.current.clear()
    }
  }, [])

  // Sembunyikan toaster saat tidak ada job.
  if (jobs.length === 0) return null

  return (
    <div
      className="fixed bottom-4 right-4 z-[90] w-[min(360px,calc(100vw-2rem))] flex flex-col gap-2 pointer-events-none"
      aria-live="polite"
      aria-label="Notifikasi upload"
    >
      {jobs.map((j) => (
        <UploadToastCard key={j.id} job={j} onDismiss={() => dismiss(j.id)} />
      ))}
    </div>
  )
}

// ── Satu kartu toast ────────────────────────────────────────────────────
function UploadToastCard({
  job,
  onDismiss,
}: {
  job: UploadJob
  onDismiss: () => void
}) {
  const isDone = job.status === "done"
  const isFailed = job.status === "failed"
  const isSettled = isDone || isFailed

  const statusLabel = (() => {
    switch (job.status) {
      case "queued":
        return "Menunggu..."
      case "uploading":
        return `Mengunggah ${job.progress}%`
      case "processing":
        return "Memproses..."
      case "done":
        return "Selesai"
      case "failed":
        return "Gagal"
    }
  })()

  const Icon = (() => {
    if (isDone) return CheckCircle2
    if (isFailed) return XCircle
    return Upload
  })()

  const iconColor = isDone
    ? "text-emerald-600 dark:text-emerald-400"
    : isFailed
      ? "text-red-600 dark:text-red-400"
      : "text-primary"

  return (
    <div
      className={`pointer-events-auto rounded-xl border bg-card shadow-lg px-3.5 py-3 text-sm transition-all animate-in slide-in-from-right-2 fade-in ${
        isSettled ? "opacity-95" : ""
      }`}
    >
      <div className="flex items-start gap-2.5">
        <Icon className={`h-5 w-5 shrink-0 mt-0.5 ${iconColor}`} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p
                className="font-medium truncate flex items-center gap-1.5"
                title={job.fileName}
              >
                <FileText className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <span className="truncate">{job.fileName}</span>
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {formatUploadBytes(job.sizeBytes)}
                <span className="mx-1.5">·</span>
                <span className={isFailed ? "text-red-600 dark:text-red-400" : ""}>
                  {statusLabel}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={onDismiss}
              className="shrink-0 inline-flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="Tutup notifikasi"
              title="Tutup"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Progress bar: tampil hanya saat uploading. Done pakai 100% hijau, failed pakai bar merah. */}
          {!isSettled && (
            <div className="mt-2 h-1.5 w-full rounded-full bg-muted overflow-hidden">
              <div
                className="h-full bg-primary transition-[width] duration-200 ease-out"
                style={{ width: `${job.progress}%` }}
              />
            </div>
          )}
          {isDone && (
            <div className="mt-2 h-1.5 w-full rounded-full bg-emerald-200 dark:bg-emerald-900/50 overflow-hidden">
              <div className="h-full bg-emerald-500" style={{ width: "100%" }} />
            </div>
          )}
          {isFailed && (
            <p className="mt-1.5 text-[11px] text-red-600 dark:text-red-400 line-clamp-2">
              {job.errorMessage ?? "Terjadi kesalahan saat upload."}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Hook pembantu: tombol "Pilih File" untuk dipanggil dari header ───
/** Buka dialog pilih file dan enqueue file yang dipilih. */
export function useUploadPicker() {
  const { enqueue } = useUploadStore()
  return {
    openPicker: () => {
      const input = document.createElement("input")
      input.type = "file"
      input.multiple = true
      input.style.display = "none"
      input.addEventListener("change", () => {
        const files = Array.from(input.files ?? [])
        if (files.length > 0) enqueue(files)
        input.remove()
      })
      document.body.appendChild(input)
      input.click()
    },
  }
}

/** Re-export helper untuk konsumen yang hanya butuh tombol generik. */
export { Button }
