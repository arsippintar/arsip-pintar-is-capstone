import { Link } from "react-router-dom"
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
  // const totalStorageFiles = storageQ.data?.file_count ?? 0

  const totalByCat = categoriesQ.data?.reduce((acc, c) => acc + c.count, 0) ?? 0
  // // Gunakan totalByCat jika sudah ter-load, atau fallback ke (totalStorageFiles - reviewCount)
  // const verifiedDocCount = categoriesQ.data
  //   ? totalByCat
  //   : Math.max(0, totalStorageFiles - reviewCount)

  const displayName = meQ.data?.user?.nama ?? user?.nama ?? "Pengguna"

  return (
    <div className="space-y-6">
      <PageHeader
        title="Beranda"
        subtitle={`Selamat datang, ${displayName}. Kelola dokumen akademikmu di sini.`}
        icon={LayoutDashboard}
      />

      {reviewCount > 0 && (
        <div className="rounded-lg border border-orange-200 bg-orange-50 p-4 dark:border-orange-900/40 dark:bg-orange-950/30 flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-full bg-orange-100 dark:bg-orange-900/50 text-orange-600 dark:text-orange-400 shrink-0">
              <FileWarning className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-orange-900 dark:text-orange-200">
                Ada {reviewCount} dokumen perlu tinjauan!
              </h4>
              <p className="text-xs text-orange-700 dark:text-orange-400">
                Beberapa dokumen memiliki akurasi klasifikasi di bawah 60% dan membutuhkan konfirmasi manual.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            className="bg-orange-600 hover:bg-orange-700 text-white shrink-0 gap-1.5"
            render={<Link to="/unggah" />}
          >
            Tinjau Sekarang
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      )}

      {/* Aksi Cepat */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <QuickAction to="/unggah" icon={FilePlus2} label="Unggah" hint="KRS / KHS / Transkrip / Sertifikat" />
        {/* <QuickAction to="/dokumen" icon={FileText} label="Dokumen" hint={`${verifiedDocCount} dokumen`} /> */}
        <QuickAction to="/dokumen" icon={FileText} label="Dokumen" hint={`${fileCount} dokumen`} />
        {/* <QuickAction to="/search" icon={Search} label="Pencarian" hint="Cari nama / isi teks" /> */}
        <QuickAction to="/kunci" icon={KeyRound} label="Kunci API" hint="Untuk ekstensi browser" />
        <QuickAction to="/profil" icon={UserCircle} label="Profil" hint="Profil anda" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Storage usage */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <div className="space-y-1">
              <CardTitle className="text-sm font-medium">Penyimpanan</CardTitle>
              <CardDescription>
                {formatBytes(used)} dari {formatBytes(quota)}
              </CardDescription>
            </div>
            <HardDrive className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold">{pct.toFixed(1)}%</div>
            <div className="mt-3 h-2 w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-primary"
                style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
              />
            </div>
            <p className="text-xs text-muted-foreground mt-3">
              {fileCount} dokumen tersimpan.
            </p>
          </CardContent>
        </Card>

        {/* Statistik per label */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <div className="space-y-1">
              <CardTitle className="text-sm font-medium">Distribusi Label</CardTitle>
              <CardDescription>Hasil klasifikasi IndoBERT / heuristik</CardDescription>
            </div>
            <Tags className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent className="space-y-2">
            {categoriesQ.isLoading && (
              <p className="text-xs text-muted-foreground">Memuat...</p>
            )}
            {!categoriesQ.isLoading && (categoriesQ.data?.length ?? 0) === 0 && (
              <p className="text-xs text-muted-foreground">
                Belum ada dokumen. <Link to="/unggah" className="text-blue-600 hover:underline">Unggah sekarang</Link>.
              </p>
            )}
            {categoriesQ.data?.map((cat) => {
              const pct = totalByCat > 0 ? (cat.count / totalByCat) * 100 : 0
              return (
                <div key={cat.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium">{cat.label}</span>
                    <span className="text-muted-foreground">
                      {cat.count} file · {formatBytes(cat.total_bytes)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full bg-primary"
                      style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </CardContent>
        </Card>
      </div>

      {/* Riwayat kosong — diarahkan ke upload */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Mulai dari sini</CardTitle>
          <CardDescription>
            Arsip Pintar akan otomatis mengenali dokumen akademikmu (KRS, KHS,
            Transkrip, Sertifikat) lewat OCR + IndoBERT, lalu menyimpannya ke
            MinIO dengan URL presigned 60 detik.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button render={<Link to="/unggah" />}>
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
      className="rounded-lg border bg-card p-4 hover:bg-accent transition-colors"
    >
      <div className="flex items-start gap-3">
        <Icon className="h-5 w-5 text-primary shrink-0 mt-0.5" />
        <div className="min-w-0">
          <div className="text-sm font-medium">{label}</div>
          {hint && (
            <div className="text-[11px] text-muted-foreground truncate">{hint}</div>
          )}
        </div>
      </div>
    </Link>
  )
}
