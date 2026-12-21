import { useMemo, useState } from "react"
import {
  BrainCircuit,
  Check,
  FlaskConical,
  FolderPlus,
  Pencil,
  Plus,
  Save,
  Tag,
  Trash2,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PageHeader } from "@/components/PageHeader"
import {
  useCreateKategoriCustom,
  useDeleteKategoriCustom,
  useKlasifikasiSettings,
  useKategoriCustom,
  useTesKlasifikasi,
  useUpdateKlasifikasiSettings,
  useUpdateKategoriCustom,
} from "@/api/hooks"
import type { KategoriCustom, KlasifikasiMode } from "@/api/endpoints/api.service"

/** Keyword dipisah koma, newline, atau titik koma. */
function parseKeywords(raw: string): string[] {
  return raw
    .split(/[,\n;]/)
    .map((k) => k.trim())
    .filter((k) => k.length > 0)
}

function keywordsToText(keywords: string[]): string {
  return keywords.join(", ")
}

const MODE_OPTIONS: {
  mode: KlasifikasiMode
  label: string
  description: string
}[] = [
  {
    mode: "MODEL",
    label: "Base model sistem",
    description:
      "Gunakan model klasifikasi bawaan Arsip Pintar (IndoBERT). Kategori mengikuti label sistem: KRS, KHS, Transkrip, Sertifikat.",
  },
  {
    mode: "KEYWORD",
    label: "OCR + persentase keyword",
    description:
      "Baca teks hasil OCR dokumen, lalu hitung persentase keyword kategori yang ditemukan. Kategori dengan persentase tertinggi yang menang.",
  },
]

export default function KlasifikasiSettingsPage() {
  const settingsQuery = useKlasifikasiSettings()
  const kategoriQuery = useKategoriCustom()

  const saveSettings = useUpdateKlasifikasiSettings()
  const createKategori = useCreateKategoriCustom()
  const updateKategori = useUpdateKategoriCustom()
  const deleteKategori = useDeleteKategoriCustom()
  const tesKlasifikasi = useTesKlasifikasi()

  // null = pakai nilai dari server; hanya diisi setelah user mengubahnya.
  const [modeOverride, setModeOverride] = useState<KlasifikasiMode | null>(null)
  const [minPercentOverride, setMinPercentOverride] = useState<number | null>(null)
  const [tersimpan, setTersimpan] = useState<string | null>(null)

  // Form kategori: null = mode tambah, otherwise = mode edit.
  const [formKategori, setFormKategori] = useState<{
    id: string | null
    nama: string
    keywords: string
    is_active: boolean
  } | null>(null)

  const [teksTes, setTeksTes] = useState("")

  const kategori = useMemo(() => kategoriQuery.data ?? [], [kategoriQuery.data])

  // Nilai efektif: pakai yang di-override user kalau ada, else dari server.
  const mode: KlasifikasiMode =
    modeOverride ?? settingsQuery.data?.mode ?? "MODEL"
  const minPercent =
    minPercentOverride ?? settingsQuery.data?.min_keyword_percent ?? 40

  const handleSimpanPengaturan = () => {
    setTersimpan(null)
    saveSettings.mutate(
      { mode, min_keyword_percent: minPercent },
      {
        onSuccess: () => {
          setModeOverride(null)
          setMinPercentOverride(null)
          setTersimpan("Preferensi klasifikasi tersimpan.")
        },
        onError: (err) => setTersimpan(`Gagal menyimpan: ${err.message}`),
      },
    )
  }

  const handleSimpanKategori = () => {
    if (!formKategori) return
    const payload = {
      nama: formKategori.nama.trim(),
      keywords: parseKeywords(formKategori.keywords),
      is_active: formKategori.is_active,
    }
    if (!payload.nama) {
      setTersimpan("Nama kategori tidak boleh kosong.")
      return
    }

    const onError = (err: Error) => setTersimpan(`Gagal menyimpan: ${err.message}`)
    if (formKategori.id) {
      updateKategori.mutate(
        { id: formKategori.id, payload },
        { onSuccess: () => { setFormKategori(null); setTersimpan("Kategori diperbarui.") }, onError },
      )
    } else {
      createKategori.mutate(payload, {
        onSuccess: () => { setFormKategori(null); setTersimpan("Kategori dibuat.") },
        onError,
      })
    }
  }

  const handleHapusKategori = (row: KategoriCustom) => {
    if (!window.confirm(`Hapus kategori "${row.nama}"?`)) return
    deleteKategori.mutate(row.id, {
      onSuccess: () => setTersimpan("Kategori dihapus."),
      onError: (err) => setTersimpan(`Gagal menghapus: ${err.message}`),
    })
  }

  const handleTes = () => {
    if (!teksTes.trim()) return
    tesKlasifikasi.mutate(
      { teks: teksTes, min_keyword_percent: minPercent },
      {
        onError: (err) => setTersimpan(`Tes gagal: ${err.message}`),
      },
    )
  }

  const hasilTes = tesKlasifikasi.data

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Pengaturan Klasifikasi"
        description="Pilih cara dokumen diklasifikasikan, dan atur kategori beserta keyword sendiri."
        breadcrumbs={[{ label: "Beranda", href: "/beranda" }, { label: "Pengaturan Klasifikasi" }]}
      />

      {tersimpan && (
        <p className="text-xs text-zinc-600 dark:text-zinc-300 rounded-lg border border-zinc-200 dark:border-zinc-800 px-3 py-2">
          {tersimpan}
        </p>
      )}

      {/* MODE KLASIFIKASI */}
      <section className="p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <BrainCircuit className="h-4 w-4 text-primary" /> Metode Klasifikasi
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Berlaku untuk upload dari portal maupun dari ekstensi browser.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {MODE_OPTIONS.map(({ mode: m, label, description }) => (
            <button
              key={m}
              type="button"
              onClick={() => setModeOverride(m)}
              className={`flex items-start justify-between gap-3 p-3.5 rounded-lg border text-left transition-all ${
                mode === m
                  ? "border-primary bg-primary/10"
                  : "border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700"
              }`}
            >
              <div>
                <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  {label}
                </span>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {description}
                </p>
              </div>
              {mode === m && <Check className="h-4 w-4 text-primary shrink-0 mt-0.5" />}
            </button>
          ))}
        </div>

        {mode === "KEYWORD" && (
          <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-1.5">
            <label
              htmlFor="min-percent"
              className="text-sm font-medium text-zinc-900 dark:text-zinc-100"
            >
              Ambang persentase minimum keyword: {minPercent}%
            </label>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Dokumen hanya otomatis terklasifikasi kalau persentase keyword yang
              ditemukan mencapai ambang ini. Kalau tidak, dokumen masuk antrean
              PERLU_TINJAUAN.
            </p>
            <input
              id="min-percent"
              type="range"
              min={1}
              max={100}
              step={1}
              value={minPercent}
              onChange={(e) => setMinPercentOverride(Number(e.target.value))}
              className="w-full accent-primary"
            />
            <div className="flex items-center gap-2">
              <Input
                type="number"
                min={1}
                max={100}
                value={minPercent}
                onChange={(e) =>
                  setMinPercentOverride(Math.min(100, Math.max(1, Number(e.target.value) || 1)))
                }
                className="w-24"
              />
              <span className="text-xs text-zinc-500 dark:text-zinc-400">%</span>
            </div>
          </div>
        )}

        <Button
          onClick={handleSimpanPengaturan}
          disabled={saveSettings.isPending}
          size="sm"
          className="text-xs"
        >
          <Save className="mr-1.5 h-3.5 w-3.5" />
          {saveSettings.isPending ? "Menyimpan…" : "Simpan Pengaturan"}
        </Button>
      </section>

      {/* KATEGORI CUSTOM */}
      <section className="p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <Tag className="h-4 w-4 text-primary" /> Kategori & Keyword
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Kategori sistem (KRS, KHS, Transkrip, Sertifikat) tetap dipakai dengan
            keyword bawaan. Menambahkan kategori dengan nama yang sama akan
            menggantikan keyword kategori sistem tersebut.
          </p>
        </div>

        {/* Form tambah / edit */}
        {formKategori ? (
          <div className="rounded-lg border border-primary/40 bg-primary/5 p-3.5 space-y-3">
            <div>
              <label
                htmlFor="nama-kategori"
                className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Nama kategori
              </label>
              <Input
                id="nama-kategori"
                value={formKategori.nama}
                onChange={(e) =>
                  setFormKategori({ ...formKategori, nama: e.target.value })
                }
                placeholder="mis. Surat Pernyataan"
                className="mt-1"
              />
            </div>
            <div>
              <label
                htmlFor="keywords-kategori"
                className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Keyword (pisahkan dengan koma)
              </label>
              <textarea
                id="keywords-kategori"
                value={formKategori.keywords}
                onChange={(e) =>
                  setFormKategori({ ...formKategori, keywords: e.target.value })
                }
                rows={3}
                placeholder="surat pernyataan, pernyataan, lazim, lulus"
                className="mt-1 w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
              />
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                {parseKeywords(formKategori.keywords).length} keyword terdaftar.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                <input
                  type="checkbox"
                  checked={formKategori.is_active}
                  onChange={(e) =>
                    setFormKategori({ ...formKategori, is_active: e.target.checked })
                  }
                  className="accent-primary"
                />
                Aktif
              </label>
              <div className="flex items-center gap-2 ml-auto">
                <Button
                  size="sm"
                  variant="outline"
                  className="text-xs"
                  onClick={() => setFormKategori(null)}
                >
                  <X className="mr-1.5 h-3.5 w-3.5" /> Batal
                </Button>
                <Button
                  size="sm"
                  className="text-xs"
                  onClick={handleSimpanKategori}
                  disabled={createKategori.isPending || updateKategori.isPending}
                >
                  <Save className="mr-1.5 h-3.5 w-3.5" /> Simpan Kategori
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <Button
            size="sm"
            variant="outline"
            className="text-xs"
            onClick={() =>
              setFormKategori({ id: null, nama: "", keywords: "", is_active: true })
            }
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" /> Tambah Kategori
          </Button>
        )}

        {/* Daftar kategori */}
        {kategori.length === 0 ? (
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Belum ada kategori custom. Saat mode keyword aktif, hanya keyword bawaan
            dari kategori sistem yang dipakai.
          </p>
        ) : (
          <ul className="space-y-2">
            {kategori.map((row) => (
              <li
                key={row.id}
                className="flex items-start justify-between gap-3 rounded-lg border border-zinc-200 dark:border-zinc-800 px-3 py-2.5"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                    {row.nama}
                    {!row.is_active && (
                      <span className="text-[10px] uppercase tracking-wide text-zinc-400 border border-zinc-300 dark:border-zinc-700 rounded px-1.5 py-0.5">
                        nonaktif
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 break-words">
                    {row.keywords.length > 0
                      ? row.keywords.join(", ")
                      : "Tidak ada keyword — kategori ini dilewati saat scoring."}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    size="icon"
                    variant="ghost"
                    title="Ubah kategori"
                    onClick={() =>
                      setFormKategori({
                        id: row.id,
                        nama: row.nama,
                        keywords: keywordsToText(row.keywords),
                        is_active: row.is_active,
                      })
                    }
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    title="Hapus kategori"
                    onClick={() => handleHapusKategori(row)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-red-500" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* TES KLASIFIKASI */}
      <section className="p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-primary" /> Tes Klasifikasi
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Tempel teks dokumen (mis. hasil OCR) untuk melihat berapa persen
            keyword tiap kategori yang cocok. Tidak menyimpan dokumen apa pun.
          </p>
        </div>

        <textarea
          value={teksTes}
          onChange={(e) => setTeksTes(e.target.value)}
          rows={4}
          placeholder="Tempel di sini teks contoh dokumen..."
          className="w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
        />

        <Button
          size="sm"
          className="text-xs"
          onClick={handleTes}
          disabled={tesKlasifikasi.isPending || !teksTes.trim()}
        >
          <FlaskConical className="mr-1.5 h-3.5 w-3.5" />
          {tesKlasifikasi.isPending ? "Menghitung…" : "Jalankan Tes"}
        </Button>

        {hasilTes && (
          <div className="space-y-2 rounded-lg border border-zinc-200 dark:border-zinc-800 p-3.5">
            <p className="text-sm text-zinc-900 dark:text-zinc-100">
              Hasil:{" "}
              <span className="font-semibold">{hasilTes.label ?? "—"}</span>{" "}
              <span
                className={`text-xs ${hasilTes.is_valid ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`}
              >
                {hasilTes.is_valid
                  ? `(di atas ambang ${hasilTes.min_keyword_percent}%)`
                  : `(di bawah ambang ${hasilTes.min_keyword_percent}%)`}
              </span>
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {hasilTes.alasan}
            </p>
            {hasilTes.keyword_cocok.length > 0 && (
              <p className="text-xs text-zinc-600 dark:text-zinc-300">
                Keyword cocok: {hasilTes.keyword_cocok.join(", ")}
              </p>
            )}
            {hasilTes.skor_per_kategori.length > 0 && (
              <ul className="space-y-1.5 pt-1">
                {hasilTes.skor_per_kategori.map((s) => (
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
          </div>
        )}
      </section>

      {kategoriQuery.isLoading && (
        <p className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-2">
          <FolderPlus className="h-3.5 w-3.5" /> Memuat kategori…
        </p>
      )}
    </div>
  )
}
