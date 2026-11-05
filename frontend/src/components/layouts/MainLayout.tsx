import { Outlet } from "react-router-dom"
import Sidebar from "@/components/navigation/Sidebar"

export default function MainLayout() {
  return (
    <div className="flex h-screen overflow-hidden bg-white dark:bg-zinc-950">
      {/* Sidebar Resizable */}
      <Sidebar />

      {/* Area Konten Utama + Footer */}
      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        <main className="flex-1 p-6 md:p-8">
          <Outlet />
        </main>

        <footer className="py-4 text-center text-sm text-muted-foreground border-t bg-white dark:bg-zinc-950">
          &copy; 2026 IS Capstone 2026. All rights reserved.
        </footer>
      </div>
    </div>
  )
}