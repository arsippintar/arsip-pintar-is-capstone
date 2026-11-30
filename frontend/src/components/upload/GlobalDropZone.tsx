/**
 * GlobalDropZone — overlay drag-drop di level aplikasi.
 *
 * Dipasang sekali di <App />. Mendengarkan `dragenter`/`dragover`/
 * `dragleave`/`drop` pada `window`, dan menampilkan full-screen
 * overlay ketika user menyeret file ke dalam jendela.
 *
 * Catatan teknis:
 *  - Pakai counter (bukan boolean) untuk melacak `dragenter`/`dragleave`
 *    karena elemen anak memicu event tersebut berulang kali — tanpa
 *    counter, overlay akan berkedip saat kursor melewati child node.
 *  - `dragover` butuh `preventDefault()` agar `drop` benar-benar fires.
 *  - `escapeToCancel` opsional agar user bisa membatalkan drop dengan Esc.
 */

import { useEffect, useRef, useState } from "react"
import { UploadCloud } from "lucide-react"
import { useUploadStore } from "./UploadProvider"

const ACCEPT_TYPES: string[] = [] // kosong = terima semua jenis file

function isFileDrag(e: DragEvent): boolean {
  if (!e.dataTransfer) return false
  const types = Array.from(e.dataTransfer.types ?? [])
  // "Files" muncul sebagai salah satu type saat drag dari OS/file manager.
  return types.includes("Files")
}

export function GlobalDropZone() {
  const { enqueue } = useUploadStore()
  const [active, setActive] = useState(false)
  const counter = useRef(0)

  useEffect(() => {
    function onDragEnter(e: DragEvent) {
      if (!isFileDrag(e)) return
      e.preventDefault()
      counter.current += 1
      if (counter.current === 1) setActive(true)
    }

    function onDragOver(e: DragEvent) {
      if (!isFileDrag(e)) return
      // Wajib di-handle agar event `drop` berikutnya bisa fires.
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy"
    }

    function onDragLeave(e: DragEvent) {
      if (!isFileDrag(e)) return
      counter.current = Math.max(0, counter.current - 1)
      if (counter.current === 0) setActive(false)
    }

    function onDrop(e: DragEvent) {
      if (!isFileDrag(e)) return
      e.preventDefault()
      counter.current = 0
      setActive(false)

      const files = Array.from(e.dataTransfer?.files ?? [])
      if (files.length > 0) enqueue(files)
    }

    // `Esc` untuk membatalkan drag state jika user ragu.
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && active) {
        counter.current = 0
        setActive(false)
      }
    }

    window.addEventListener("dragenter", onDragEnter)
    window.addEventListener("dragover", onDragOver)
    window.addEventListener("dragleave", onDragLeave)
    window.addEventListener("drop", onDrop)
    window.addEventListener("keydown", onKeyDown)

    return () => {
      window.removeEventListener("dragenter", onDragEnter)
      window.removeEventListener("dragover", onDragOver)
      window.removeEventListener("dragleave", onDragLeave)
      window.removeEventListener("drop", onDrop)
      window.removeEventListener("keydown", onKeyDown)
    }
  }, [enqueue, active])

  if (!active) return null

  return (
    <div
      className="fixed inset-0 z-[100] pointer-events-none flex items-center justify-center"
      aria-live="polite"
    >
      {/* backdrop blur + ring */}
      <div className="absolute inset-0 bg-primary/15 backdrop-blur-sm border-4 border-dashed border-primary/70 rounded-md" />

      <div className="relative pointer-events-auto bg-card border-2 border-primary rounded-2xl shadow-2xl px-8 py-7 flex flex-col items-center gap-3 text-center max-w-md mx-4">
        <div className="h-14 w-14 rounded-full bg-primary/10 grid place-items-center">
          <UploadCloud className="h-8 w-8 text-primary" />
        </div>
        <div>
          <p className="text-base font-semibold">Lepas untuk unggah dokumen</p>
          <p className="text-xs text-muted-foreground mt-1">
            Satu atau banyak file. Akan diunggah otomatis dan muncul sebagai
            notifikasi di kanan bawah.
          </p>
        </div>
        <p className="text-[10px] text-muted-foreground/80 mt-1">
          Tekan Esc untuk batal
        </p>
      </div>
    </div>
  )
}

// Re-export biar import di App.tsx ringkas.
export const ACCEPTED_MIME = ACCEPT_TYPES
