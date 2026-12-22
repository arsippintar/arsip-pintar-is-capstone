import { Link, useNavigate } from "react-router-dom"
import { ArrowLeft, Home, FileQuestion } from "lucide-react"
import { Button } from "@/components/ui/button"

export default function NotFoundPage() {
  const navigate = useNavigate()

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-4 text-center dark:bg-zinc-950">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 mb-4">
        <FileQuestion className="h-6 w-6" />
      </div>

      <p className="text-xs font-semibold uppercase tracking-widest text-zinc-500 dark:text-zinc-400">
        Error 404
      </p>
      <h1 className="mt-2 text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
        Halaman tidak ditemukan
      </h1>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        Halaman yang Anda cari tidak tersedia, mungkin sudah dipindahkan atau alamat URL-nya kurang tepat.
      </p>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
        <Button variant="outline" onClick={() => navigate(-1)} className="gap-1.5">
          <ArrowLeft className="h-4 w-4" />
          Kembali
        </Button>
        <Button
          className="bg-zinc-900 text-zinc-50 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 gap-1.5"
          render={<Link to="/beranda" />}
        >
          <Home className="h-4 w-4" />
          Ke Beranda
        </Button>
      </div>
    </div>
  )
}
