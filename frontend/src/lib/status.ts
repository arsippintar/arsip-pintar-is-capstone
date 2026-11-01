/**
 * @lib/status
 *
 * Konstanta status dokumen (mirror backend/app/core/status.py).
 * Dipakai oleh FE untuk discriminator UI badge, filter list, dan
 * routing navigasi pasca-upload.
 *
 * Alur:
 *   MENUNGGU      → file baru masuk antrian
 *   DIPROSES      → OCR + kompresi berjalan
 *   TERKLASIFIKASI → confidence >= threshold → muncul di halaman Dokumen
 *   PERLU_TINJAUAN → confidence < threshold → muncul di halaman Upload
 *                    sampai user memilih label final.
 *   DIHAPUS       → soft-delete (tidak ditampilkan di list).
 */

export const DokumenStatus = {
  MENUNGGU: "MENUNGGU",
  DIPROSES: "DIPROSES",
  TERKLASIFIKASI: "TERKLASIFIKASI",
  PERLU_TINJAUAN: "PERLU_TINJAUAN",
  DIHAPUS: "DIHAPUS",
} as const

export type DokumenStatusValue =
  (typeof DokumenStatus)[keyof typeof DokumenStatus]

export const PIPELINE_STATUSES: ReadonlyArray<DokumenStatusValue> = [
  DokumenStatus.MENUNGGU,
  DokumenStatus.DIPROSES,
  DokumenStatus.TERKLASIFIKASI,
  DokumenStatus.PERLU_TINJAUAN,
]

/** Label Indonesia singkat untuk badge. */
export const STATUS_LABEL: Record<DokumenStatusValue, string> = {
  [DokumenStatus.MENUNGGU]: "Menunggu",
  [DokumenStatus.DIPROSES]: "Diproses",
  [DokumenStatus.TERKLASIFIKASI]: "Terklasifikasi",
  [DokumenStatus.PERLU_TINJAUAN]: "Perlu Tinjauan",
  [DokumenStatus.DIHAPUS]: "Dihapus",
}

/** Warna Tailwind per status untuk badge. Pakai kelas semantic. */
export const STATUS_BADGE_CLASS: Record<DokumenStatusValue, string> = {
  [DokumenStatus.MENUNGGU]: "bg-slate-100 text-slate-700 border-slate-200",
  [DokumenStatus.DIPROSES]: "bg-amber-100 text-amber-800 border-amber-200",
  [DokumenStatus.TERKLASIFIKASI]: "bg-emerald-100 text-emerald-800 border-emerald-200",
  [DokumenStatus.PERLU_TINJAUAN]: "bg-orange-100 text-orange-800 border-orange-200",
  [DokumenStatus.DIHAPUS]: "bg-zinc-100 text-zinc-500 border-zinc-200",
}
