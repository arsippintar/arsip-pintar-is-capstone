import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { AnimatedNumber } from "@/components/AnimatedNumber"
import {
  LayoutDashboard,
  FilePlus2,
  FileText,
  KeyRound,
  HardDrive,
  Tags,
  UserCircle,
  FileWarning,
  ArrowRight,
  Search,
  ChevronRight,
  Upload,
} from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/PageHeader"
import {
  useDashboardCategories,
  useStorageStats,
  useMe,
  useReviewQueue,
} from "@/api/hooks"
import { useAuthStore } from "@/stores/useAuthStore"
import { formatBytes } from "@/lib/format"

export default function DashboardPage() {
  const { user } = useAuthStore()
  const meQ = useMe()
  const storageQ = useStorageStats()
  const categoriesQ = useDashboardCategories()
  const queueQ = useReviewQueue()

  const reviewItems = queueQ.data?.items ?? []
  const reviewCount = reviewItems.length

  const used = storageQ.data?.used_bytes ?? 0
  const quota = storageQ.data?.quota_bytes ?? 0
  const pct = storageQ.data?.used_pct ?? 0
  const fileCount = storageQ.data?.file_count ?? 0
  const totalByCat = categoriesQ.data?.reduce((acc, c) => acc + c.count, 0) ?? 0

  const displayName = meQ.data?.user?.nama ?? user?.nama ?? "Pengguna"

  return (
    <div className="space-y-6">
      <PageHeader
        title="Beranda"
        subtitle={`Selamat datang, ${displayName}. Kelola dan pantau dokumen akademikmu di sini.`}
        icon={LayoutDashboard}
        actions={
          <Button
            className="bg-zinc-900 text-zinc-50 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 gap-1.5"
            render={<Link to="/unggah" />}
          >
            <Upload className="h-4 w-4" />
            Unggah Dokumen
          </Button>
        }
      />

      {/* ── Banner Perlu Tinjauan ────────────────────────────────── */}
      {reviewCount > 0 && (
        <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 p-4 dark:border-amber-900/50 dark:bg-amber-950/30 flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300 shrink-0">
              <FileWarning className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <h4 className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                Ada {reviewCount} dokumen perlu tinjauan
              </h4>
              <p className="text-xs text-amber-700 dark:text-amber-400">
                Beberapa dokumen memiliki tingkat kepercayaan rendah dan membutuhkan konfirmasi label manual.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            className="bg-amber-600 hover:bg-amber-700 text-white shrink-0 gap-1.5"
            render={<Link to="/unggah" />}
          >
            Tinjau Sekarang
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}

      {/* ── Ringkasan KPI Utama ──────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="border-zinc-200/80 dark:border-zinc-800">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Total Dokumen
            </CardTitle>
            <FileText className="h-4 w-4 text-zinc-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">
              <AnimatedNumber value={fileCount} duration={1000} />
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              <AnimatedNumber value={totalByCat} duration={1000} /> terklasifikasi dalam{" "}
              <AnimatedNumber value={categoriesQ.data?.length ?? 0} duration={900} /> label
            </p>
          </CardContent>
        </Card>

        <Card className="border-zinc-200/80 dark:border-zinc-800">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Penyimpanan Terpakai
            </CardTitle>
            <HardDrive className="h-4 w-4 text-zinc-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">
              <AnimatedNumber value={pct} decimals={1} suffix="%" duration={1100} />
            </div>
            <p className="text-xs text-muted-foreground mt-1 tabular-nums">
              {formatBytes(used)} dari {formatBytes(quota)}
            </p>
          </CardContent>
        </Card>

        <Card className="border-zinc-200/80 dark:border-zinc-800">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Antrean Tinjauan
            </CardTitle>
            <FileWarning className="h-4 w-4 text-zinc-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">
              <AnimatedNumber value={reviewCount} duration={900} />
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {reviewCount > 0 ? "Menunggu konfirmasi label" : "Semua dokumen sudah berlabel"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* ── Aksi Cepat ───────────────────────────────────────────── */}
      <div className="space-y-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground px-0.5">
          Aksi Cepat
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <QuickAction to="/unggah" icon={FilePlus2} label="Unggah" hint="KRS, KHS, Transkrip" />
          <QuickAction to="/dokumen" icon={FileText} label="Dokumen" hint={`${fileCount} berkas`} />
          <QuickAction to="/pencarian" icon={Search} label="Pencarian" hint="Cari nama & teks OCR" />
          <QuickAction to="/kunci" icon={KeyRound} label="Kunci API" hint="Ekstensi browser" />
          <QuickAction to="/profil" icon={UserCircle} label="Profil" hint="Kelola akun" />
        </div>
      </div>

      {/* ── Penyimpanan & Distribusi Label ───────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="border-zinc-200/80 dark:border-zinc-800 flex flex-col justify-between">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <div className="space-y-1">
              <CardTitle className="text-sm font-semibold text-foreground">
                Kapasitas Penyimpanan
              </CardTitle>
              <CardDescription className="tabular-nums">
                {formatBytes(used)} digunakan dari kuota {formatBytes(quota)}
              </CardDescription>
            </div>
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
              <HardDrive className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-end justify-between">
              <span className="text-3xl font-semibold tracking-tight text-foreground tabular-nums">
                <AnimatedNumber value={pct} decimals={1} suffix="%" duration={1100} />
              </span>
              <span className="text-xs text-muted-foreground tabular-nums">
                Sisa {formatBytes(Math.max(0, quota - used))}
              </span>
            </div>
            <AnimatedBar value={pct} heightClass="h-2.5" delay={100} />
            <div className="flex items-center justify-between pt-2 border-t border-zinc-100 dark:border-zinc-800/80 text-xs text-muted-foreground">
              <span>
                <AnimatedNumber value={fileCount} duration={1000} /> dokumen tersimpan
              </span>
              <Link
                to="/dokumen"
                className="inline-flex items-center gap-0.5 font-medium text-foreground hover:underline underline-offset-4"
              >
                Kelola
                <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </CardContent>
        </Card>

        <Card className="border-zinc-200/80 dark:border-zinc-800">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <div className="space-y-1">
              <CardTitle className="text-sm font-semibold text-foreground">
                Distribusi Label
              </CardTitle>
              <CardDescription>
                Pengelompokan otomatis dari IndoBERT &amp; keyword OCR
              </CardDescription>
            </div>
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
              <Tags className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {categoriesQ.isLoading && (
              <p className="text-xs text-muted-foreground py-4 text-center">
                Memuat statistik label...
              </p>
            )}
            {!categoriesQ.isLoading && (categoriesQ.data?.length ?? 0) === 0 && (
              <div className="py-6 text-center space-y-1.5">
                <p className="text-xs text-muted-foreground">Belum ada dokumen terklasifikasi.</p>
                <Link
                  to="/unggah"
                  className="inline-block text-xs font-medium text-foreground underline underline-offset-4 hover:opacity-80"
                >
                  Unggah dokumen pertamamu
                </Link>
              </div>
            )}
            {categoriesQ.data?.map((cat, idx) => {
              const catPct = totalByCat > 0 ? (cat.count / totalByCat) * 100 : 0
              return (
                <div key={cat.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium text-foreground truncate">{cat.label}</span>
                    <span className="text-muted-foreground tabular-nums shrink-0">
                      <AnimatedNumber value={cat.count} duration={900} /> file ·{" "}
                      {formatBytes(cat.total_bytes)} (
                      <AnimatedNumber value={catPct} decimals={0} suffix="%" duration={1000} />)
                    </span>
                  </div>
                  <AnimatedBar value={catPct} heightClass="h-2" delay={120 + idx * 80} />
                </div>
              )
            })}
          </CardContent>
        </Card>
      </div>

      {/* ── Panduan Singkat ──────────────────────────────────────── */}
      <Card className="border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/30">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold text-foreground">
            Mulai dari sini
          </CardTitle>
          <CardDescription>
            Arsip Pintar otomatis mengenali dokumen akademikmu (KRS, KHS, Transkrip, Sertifikat)
            melalui OCR &amp; klasifikasi cerdas, mengompresi file di memori, lalu menyimpannya dengan aman.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button
            className="bg-zinc-900 text-zinc-50 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            render={<Link to="/unggah" />}
          >
            Unggah Dokumen
          </Button>
          <Button variant="outline" render={<Link to="/dokumen" />}>
            Lihat Daftar
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}

function AnimatedBar({
  value,
  heightClass = "h-2",
  delay = 0,
}: {
  value: number
  heightClass?: string
  delay?: number
}) {
  const [width, setWidth] = useState(0)
  const clamped = Math.max(0, Math.min(100, value))

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setWidth(clamped)
    }, delay)
    return () => window.clearTimeout(timer)
  }, [clamped, delay])

  return (
    <div className={`${heightClass} w-full rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden`}>
      <div
        className="h-full rounded-full bg-zinc-900 dark:bg-zinc-100"
        style={{
          width: `${width}%`,
          transition: "width 1000ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      />
    </div>
  )
}

function QuickAction({
  to,
  icon: Icon,
  label,
  hint,
}: {
  to: string
  icon: typeof FilePlus2
  label: string
  hint?: string
}) {
  return (
    <Link
      to={to}
      className="group rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-card p-3.5 hover:bg-zinc-50 dark:hover:bg-zinc-900 hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 group-hover:bg-zinc-900 group-hover:text-zinc-50 dark:group-hover:bg-zinc-100 dark:group-hover:text-zinc-900 transition-colors shrink-0">
          <Icon className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <div className="text-sm font-medium text-foreground truncate">{label}</div>
          {hint && (
            <div className="text-[11px] text-muted-foreground truncate mt-0.5">{hint}</div>
          )}
        </div>
      </div>
    </Link>
  )
}
