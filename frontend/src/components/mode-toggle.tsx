import { Moon, Sun } from "lucide-react"
import { useTheme } from "@/components/providers/theme-provider"

interface ModeToggleProps {
  isCollapsed?: boolean
}

/**
 * Toggle dark/light mode. Menggunakan ThemeProvider yang sudah ada.
 * UI sengaja minimalis — bukan komponen shadcn resmi karena shadcn
 * base-nova tidak punya registry "mode-toggle".
 */
export function ModeToggle({ isCollapsed = false }: ModeToggleProps) {
  const { theme, setTheme } = useTheme()
  const isDark = theme === "dark"

  const toggle = () => setTheme(isDark ? "light" : "dark")

  return (
    <button
      type="button"
      onClick={toggle}
      title={isDark ? "Mode terang" : "Mode gelap"}
      aria-label={isDark ? "Mode terang" : "Mode gelap"}
      className={`w-full flex items-center rounded-lg text-xs font-medium transition-colors border border-transparent hover:border-zinc-200 dark:hover:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800/80 text-zinc-700 dark:text-zinc-300 ${
        isCollapsed ? "h-9 justify-center px-0" : "h-9 justify-start px-2.5 gap-2.5"
      }`}
    >
      {isDark ? (
        <Moon className="h-4 w-4 shrink-0 text-zinc-500 dark:text-zinc-400" />
      ) : (
        <Sun className="h-4 w-4 shrink-0 text-zinc-500 dark:text-zinc-400" />
      )}
      {!isCollapsed && (
        <span className="truncate flex-1 text-left">
          {isDark ? "Mode Gelap" : "Mode Terang"}
        </span>
      )}
    </button>
  )
}
