/**
 * UploadProvider — manager upload global level aplikasi.
 *
 * Menyimpan daftar job upload aktif (queued/uploading/done/failed) di
 * React state. Setiap file yang di-drop / dipilih via dialog akan
 * menerima ID internal; progress real-time diambil dari event
 * `onUploadProgress` axios (F-UPL-01). Begitu backend merespons,
 * status berubah ke "done" atau "failed" dan item otomatis dibuang
 * dari toaster setelah beberapa detik.
 *
 * Komponen UI:
 *  - <UploadProvider>           : membungkus aplikasi, menyediakan state.
 *  - <GlobalDropZone>           : overlay full-screen saat user drag file.
 *  - <UploadToaster>            : daftar notifikasi progress di kanan bawah.
 *
 * Cara pakai:
 *  - Pasang <UploadProvider> di App.tsx sedini mungkin (di dalam QueryClient).
 *  - Pasang <GlobalDropZone /> + <UploadToaster /> sebagai children.
 *  - Komponen halaman manapun boleh pakai hook `useUploadStore()` untuk
 *    menambahkan job (mis. halaman Upload yang sudah ada bisa reuse ini).
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from "react"
import { useQueryClient } from "@tanstack/react-query"
import { api } from "@/api/client"
import { BACKEND_CONFIG } from "@/api/config"
import { qkDashboard } from "@/api/hooks"
import { AxiosError } from "axios"

// ── Tipe job upload ────────────────────────────────────────────────────
export type UploadStatus =
  | "queued"      // menunggu giliran (saat ini paralel langsung jalan, tapi state ini tersedia)
  | "uploading"   // sedang kirim ke server
  | "processing"  // server selesai, OCR/AI masih di belakang layar
  | "done"        // sukses
  | "failed"      // gagal

export interface UploadJob {
  id: string
  fileName: string
  sizeBytes: number
  progress: number        // 0..100
  status: UploadStatus
  errorMessage?: string
  startedAt: number
  finishedAt?: number
}

interface State {
  jobs: UploadJob[]
}

type Action =
  | { type: "add"; job: UploadJob }
  | { type: "progress"; id: string; progress: number }
  | { type: "status"; id: string; status: UploadStatus; errorMessage?: string }
  | { type: "remove"; id: string }

const initialState: State = { jobs: [] }

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "add":
      return { jobs: [action.job, ...state.jobs] }
    case "progress":
      return {
        jobs: state.jobs.map((j) =>
          j.id === action.id ? { ...j, progress: action.progress } : j,
        ),
      }
    case "status":
      return {
        jobs: state.jobs.map((j) =>
          j.id === action.id
            ? {
                ...j,
                status: action.status,
                errorMessage: action.errorMessage,
                finishedAt:
                  action.status === "done" || action.status === "failed"
                    ? Date.now()
                    : j.finishedAt,
                progress: action.status === "done" ? 100 : j.progress,
              }
            : j,
        ),
      }
    case "remove":
      return { jobs: state.jobs.filter((j) => j.id !== action.id) }
  }
}

// ── Context ─────────────────────────────────────────────────────────────
interface UploadContextValue {
  jobs: UploadJob[]
  /**
   * Daftarkan file untuk di-upload. Mengembalikan ID job agar caller
   * bisa referensi bila perlu. Upload berjalan paralel (axios + tag
   * per file). Throws hanya kalau `files` kosong.
   */
  enqueue: (files: File[]) => string[]
  /** Hapus notifikasi tertentu (mis. user klik close). */
  dismiss: (id: string) => void
  /** Hapus semua job yang sudah selesai. */
  clearFinished: () => void
}

const UploadContext = createContext<UploadContextValue | null>(null)

// ── Helper: generate ID unik ────────────────────────────────────────────
function makeId(): string {
  return `up_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

// ── Helper: format bytes (dipakai toaster) ─────────────────────────────
export function formatUploadBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—"
  const units = ["B", "KB", "MB", "GB"]
  let n = bytes
  let i = 0
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024
    i++
  }
  return `${n.toFixed(n < 10 && i > 0 ? 1 : 0)} ${units[i]}`
}

// ── Batas realistis: tolak file > 50MB di level klien ──────────────────
// Backend tidak membatasi eksplisit; 50MB cukup besar untuk dokumen
// akademik (PDF, foto, slide) sekaligus mencegah upload tidak sengaja
// yang akan gagal di tengah jalan.
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024

export function UploadProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState)
  const qc = useQueryClient()

  const performUpload = useCallback((file: File, jobId: string) => {
    // Tandai "uploading" agar toaster langsung menampilkan progress 0.
    dispatch({ type: "status", id: jobId, status: "uploading" })

    const fd = new FormData()
    fd.append("file", file)

    // Pakai axios `api` instance langsung agar interceptor auth tetap
    // jalan (cookies otomatis). Jangan lewat React Query — kita butuh
    // akses `onUploadProgress` dan kontrol lifecycle yang lebih longgar.
    api
      .post(BACKEND_CONFIG.paths.dokumen.upload, fd, {
        headers: { "Content-Type": "multipart/form-data" },
        // Backend RAM-First + OCR bisa makan waktu > 30 detik.
        timeout: 5 * 60_000,
        onUploadProgress: (e) => {
          if (!e.total) return
          const pct = Math.min(99, Math.round((e.loaded / e.total) * 100))
          dispatch({ type: "progress", id: jobId, progress: pct })
        },
      })
      .then(() => {
        dispatch({ type: "status", id: jobId, status: "done" })
      })
      .catch((err: unknown) => {
        let msg = "Upload gagal"
        if (err instanceof AxiosError) {
          const detail = (err.response?.data as { detail?: string })?.detail
          msg = detail || err.message || msg
        } else if (err instanceof Error) {
          msg = err.message
        }
        dispatch({
          type: "status",
          id: jobId,
          status: "failed",
          errorMessage: msg,
        })
      })
  }, [])

  const enqueue = useCallback(
    (files: File[]) => {
      if (files.length === 0) return []

      const ids: string[] = []
      for (const file of files) {
        const id = makeId()
        ids.push(id)
        const tooBig = file.size > MAX_UPLOAD_BYTES
        const job: UploadJob = {
          id,
          fileName: file.name,
          sizeBytes: file.size,
          progress: 0,
          status: tooBig ? "failed" : "uploading",
          errorMessage: tooBig
            ? `File terlalu besar (maks ${formatUploadBytes(MAX_UPLOAD_BYTES)})`
            : undefined,
          startedAt: Date.now(),
          finishedAt: tooBig ? Date.now() : undefined,
        }
        dispatch({ type: "add", job })

        if (tooBig) continue

        // Jalankan upload paralel; kalau perlu throttle tinggal ubah
        // bagian ini jadi antrian.
        performUpload(file, id)
      }
      return ids
    },
    [performUpload],
  )

  const dismiss = useCallback((id: string) => {
    dispatch({ type: "remove", id })
  }, [])

  const clearFinished = useCallback(() => {
    // Jangan hapus job yang sedang berjalan; hanya yang sudah settle.
    state.jobs.forEach((j) => {
      if (j.status === "done" || j.status === "failed") {
        dispatch({ type: "remove", id: j.id })
      }
    })
  }, [state.jobs])

  // Pantau job yang baru selesai → invalidate query supaya list
  // dokumen di halaman lain otomatis refresh (tanpa full reload).
  // Pakai `settledIds`Ref untuk mencegah invalidate berulang untuk
  // job yang sama.
  const settledRef = useRef<Set<string>>(new Set())
  useEffect(() => {
    let shouldInvalidateList = false
    let shouldInvalidateDashboard = false
    for (const j of state.jobs) {
      const settled = j.status === "done" || j.status === "failed"
      if (!settled) continue
      if (settledRef.current.has(j.id)) continue
      settledRef.current.add(j.id)
      if (j.status === "done") {
        shouldInvalidateList = true
        shouldInvalidateDashboard = true
      }
    }
    // Bersihkan ref dari job yang sudah di-dismiss.
    const liveIds = new Set<string>(state.jobs.map((j) => j.id))
    for (const id of Array.from(settledRef.current) as string[]) {
      if (!liveIds.has(id)) settledRef.current.delete(id)
    }
    if (shouldInvalidateList) {
      qc.invalidateQueries({ queryKey: ["dokumen", "list"] })
    }
    if (shouldInvalidateDashboard) {
      qc.invalidateQueries({ queryKey: qkDashboard.categories })
      qc.invalidateQueries({ queryKey: qkDashboard.storage })
    }
  }, [state.jobs, qc])

  const value = useMemo<UploadContextValue>(
    () => ({ jobs: state.jobs, enqueue, dismiss, clearFinished }),
    [state.jobs, enqueue, dismiss, clearFinished],
  )

  return (
    <UploadContext.Provider value={value}>{children}</UploadContext.Provider>
  )
}

export function useUploadStore(): UploadContextValue {
  const ctx = useContext(UploadContext)
  if (!ctx) {
    throw new Error("useUploadStore must be used within an <UploadProvider>")
  }
  return ctx
}
