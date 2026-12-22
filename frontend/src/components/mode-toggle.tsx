import { Moon, Sun } from "lucide-react"
import { useTheme } from "@/components/providers/theme-provider"

interface ModeToggleProps {
  isCollapsed?: boolean
}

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
        isCollapsed ? "h-9 justify-center px-0" : "h-9 justify-between px-2.5 gap-2"
      }`}
    >
      <span className="flex items-center gap-2.5 min-w-0">
        {isDark ? (
          <Moon className="h-4 w-4 shrink-0 text-zinc-500 dark:text-zinc-400" />
        ) : (
          <Sun className="h-4 w-4 shrink-0 text-zinc-500 dark:text-zinc-400" />
        )}
        {!isCollapsed && (
          <span className="truncate text-left">
            {isDark ? "Mode Gelap" : "Mode Terang"}
          </span>
        )}
      </span>

      {!isCollapsed && (
        <span
          aria-hidden="true"
          className={`relative inline-flex h-4.5 w-8 shrink-0 items-center rounded-full border transition-colors ${
            isDark
              ? "bg-zinc-100 border-zinc-200"
              : "bg-zinc-200 border-zinc-300/70"
          }`}
        >
          <span
            className={`inline-block h-3 w-3 rounded-full transition-transform ${
              isDark
                ? "translate-x-4 bg-zinc-900"
                : "translate-x-0.5 bg-white shadow-xs"
            }`}
          />
        </span>
      )}
    </button>
  )
}
