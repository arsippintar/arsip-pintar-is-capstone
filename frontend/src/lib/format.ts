/**
 * Format bytes → human readable.
 *
 * Pakai basis 1024 (binary), bukan 1000 (SI) — sesuai dengan cara
 * `df -h`/file manager OS menampilkan ukuran file. Cap unit di TB;
 * angka lebih besar akan jadi "1024.0 TB" (cukup untuk use-case arsip).
 */
export function formatBytes(bytes: number, decimals = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B"
  const k = 1024
  const units = ["B", "KB", "MB", "GB", "TB"]
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(k)))
  return `${(bytes / Math.pow(k, i)).toFixed(decimals)} ${units[i]}`
}

/** Persentase dengan clamp 0–100 + desimal opsional. */
export function formatPct(pct: number, decimals = 1): string {
  const clamped = Math.max(0, Math.min(100, pct))
  return `${clamped.toFixed(decimals)}%`
}

/** ISO timestamp → "12 Mar 2025, 09:30" (id-ID locale). */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—"
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return "—"
  return d.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}
