import { Link, useNavigate } from "react-router-dom"
import { Button } from "@/components/ui/button"

export default function NotFoundPage() {
  const navigate = useNavigate()

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-gray-50 px-4 text-center dark:bg-zinc-950">
      <p className="text-sm font-medium text-blue-600">404</p>
      <h1 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-4xl">
        Halaman tidak ditemukan
      </h1>
      <p className="max-w-md text-sm text-muted-foreground">
        Halaman yang Anda cari tidak tersedia, mungkin sudah dipindahkan atau URL-nya salah.
      </p>
      <div className="mt-2 flex items-center gap-3">
        <Button variant="outline" onClick={() => navigate(-1)}>
          Kembali
        </Button>
        <Button render={<Link to="/dashboard" />}>
          Ke Dashboard
        </Button>
      </div>
    </div>
  )
}