import { Outlet } from "react-router-dom"
import Sidebar from "@/components/navigation/Sidebar"
import { Code2 } from "lucide-react";

export default function MainLayout() {
  return (
    <div className="flex flex-col md:flex-row min-h-screen md:h-screen md:overflow-hidden bg-white dark:bg-zinc-950">
      {/* Sidebar Resizable */}
      <Sidebar />

      {/* Area Konten Utama + Footer */}
      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        <main className="flex-1 p-6 md:p-8">
          <Outlet />
        </main>

        <footer className="py-4 text-center text-sm text-muted-foreground border-t bg-white dark:bg-zinc-950">
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2">
            <span>&copy; 2026 IS Capstone 2026. All rights reserved.</span>
            <span className="hidden sm:inline">&bull;</span>
            <a
              href="https://github.com/arsippintar/arsip-pintar-is-capstone"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-medium hover:text-foreground transition-colors"
            >
              <Code2  className="h-4 w-4" />
              <span>Arsip Pintar</span>
            </a>
          </div>
        </footer>

      </div>
    </div>
  )
}