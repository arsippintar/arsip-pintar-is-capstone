import { useEffect, useRef, useState, type ComponentType } from "react"
import { Link, useLocation, useNavigate } from "react-router-dom"
import {
  LayoutDashboard,
  FileText,
  FilePlus2,
  KeyRound,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  UserCircle,
  ShieldCheck,
  HardDrive,
  Users,
  Brain,
  ShieldQuestion,
  Cloud,
  Menu,
  X,
  Settings,
  Search,
  ChevronDown,
  ChevronsUpDown,
} from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { ModeToggle } from "@/components/mode-toggle"
import { LanguageToggle } from "@/components/language-toggle"
import { Spinner } from "@/components/Spinner"
import { useAuthStore } from "@/stores/useAuthStore"
import { useLogout } from "@/api/hooks"
import { isAdminUser } from "@/lib/auth"
import { markExplicitLogout } from "@/api/client"
import { formatBytes } from "@/lib/format"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"

const SIDEBAR_WIDTH_KEY = "sidebar-width"
const SIDEBAR_COLLAPSED_KEY = "sidebar-collapsed"
const ADMIN_OPEN_KEY = "sidebar-admin-open"

const APP_VERSION = "v.1.1.1-beta"
const APP_SLOGAN = "Arsip akademik rapi, cari dalam detik."

const MIN_WIDTH = 240
const MAX_WIDTH = 420
const DEFAULT_WIDTH = 260

function initialsFromName(name: string): string {
  return (
    name
      ?.split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "?"
  )
}

type NavEntry = {
  type: "link"
  label: string
  path: string
  icon: ComponentType<{ className?: string }>
  badge?: number
}

const MAIN_NAV_ITEMS: NavEntry[] = [
  { type: "link", label: "Beranda", path: "/beranda", icon: LayoutDashboard },
  { type: "link", label: "Dokumen", path: "/dokumen", icon: FileText },
  { type: "link", label: "Unggah", path: "/unggah", icon: FilePlus2 },
  { type: "link", label: "Pencarian", path: "/pencarian", icon: Search },
]

const ACCESS_NAV_ITEMS: NavEntry[] = [
  { type: "link", label: "Kunci API", path: "/kunci", icon: KeyRound },
  { type: "link", label: "Profil", path: "/profil", icon: UserCircle },
]

const ADMIN_NAV_ITEMS: NavEntry[] = [
  { type: "link", label: "Storage Monitor", path: "/admin/storage", icon: HardDrive },
  { type: "link", label: "User Management", path: "/admin/users", icon: Users },
  { type: "link", label: "API Key (admin)", path: "/admin/api-keys", icon: KeyRound },
  { type: "link", label: "Model Upload", path: "/admin/models", icon: Brain },
  { type: "link", label: "SSO Settings", path: "/admin/sso", icon: ShieldQuestion },
  { type: "link", label: "Google Drive", path: "/admin/gdrive", icon: Cloud },
]

export interface SidebarProps {
  /** Jumlah dokumen di antrean PERLU_TINJAUAN (opsional, untuk badge menu Unggah). */
  reviewCount?: number
}

export default function Sidebar({ reviewCount = 0 }: SidebarProps) {
  const location = useLocation()
  const navigate = useNavigate()
  const { user, clear } = useAuthStore()
  const logoutMutation = useLogout()

  const [isCollapsed, setIsCollapsed] = useState(
    () => localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true",
  )
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const saved = localStorage.getItem(SIDEBAR_WIDTH_KEY)
    return saved ? parseInt(saved, 10) : DEFAULT_WIDTH
  })
  const [isAdminOpen, setIsAdminOpen] = useState(
    () => localStorage.getItem(ADMIN_OPEN_KEY) !== "false",
  )
  const [isResizing, setIsResizing] = useState(false)
  const [isMobileOpen, setIsMobileOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState("")
  const [showLogoutDialog, setShowLogoutDialog] = useState(false)

  const sidebarRef = useRef<HTMLElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  const isActive = (path: string) =>
    path === "/beranda"
      ? location.pathname === "/" || location.pathname === path
      : location.pathname === path || location.pathname.startsWith(path + "/")

  const handleLogout = () => {
    markExplicitLogout()
    clear()
    navigate("/login", { replace: true })
    logoutMutation.mutate()
  }

  // Hitung kuota penyimpanan user dari auth store
  const usedBytes = user?.penyimpanan_terpakai_byte ?? 0
  const quotaBytes = user?.kuota_penyimpanan_byte ?? 0
  const storagePct = quotaBytes > 0 ? Math.min(100, Math.round((usedBytes / quotaBytes) * 100)) : 0

  // Sisipkan badge counter pada menu Unggah jika ada antrean PERLU_TINJAUAN
  const mainItemsWithBadge = MAIN_NAV_ITEMS.map((item) =>
    item.path === "/unggah" && reviewCount > 0 ? { ...item, badge: reviewCount } : item,
  )

  const q = searchQuery.trim().toLowerCase()
  const filteredMainItems = q
    ? mainItemsWithBadge.filter((n) => n.label.toLowerCase().includes(q))
    : mainItemsWithBadge
  const filteredAccessItems = q
    ? ACCESS_NAV_ITEMS.filter((n) => n.label.toLowerCase().includes(q))
    : ACCESS_NAV_ITEMS
  const filteredAdminItems = q
    ? ADMIN_NAV_ITEMS.filter((n) => n.label.toLowerCase().includes(q))
    : ADMIN_NAV_ITEMS

  const hasSearchMatch =
    filteredMainItems.length > 0 ||
    filteredAccessItems.length > 0 ||
    (isAdminUser(user) && filteredAdminItems.length > 0)

  const showAdminMenu = isAdminUser(user)

  // Tutup drawer mobile saat route berubah
  useEffect(() => {
    setIsMobileOpen(false)
  }, [location.pathname])

  // Shortcut keyboard Ctrl+K / Cmd+K untuk fokus ke "Cari menu..."
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        if (window.innerWidth < 768) {
          setIsMobileOpen(true)
        } else {
          setIsCollapsed(false)
        }
        setTimeout(() => searchInputRef.current?.focus(), 100)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  // Resize handle desktop
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing) return
      const newWidth = e.clientX
      if (newWidth >= MIN_WIDTH && newWidth <= MAX_WIDTH) {
        setSidebarWidth(newWidth)
        localStorage.setItem(SIDEBAR_WIDTH_KEY, newWidth.toString())
      }
    }
    const handleMouseUp = () => setIsResizing(false)
    if (isResizing) {
      document.addEventListener("mousemove", handleMouseMove)
      document.addEventListener("mouseup", handleMouseUp)
      document.body.style.cursor = "col-resize"
      document.body.style.userSelect = "none"
    }
    return () => {
      document.removeEventListener("mousemove", handleMouseMove)
      document.removeEventListener("mouseup", handleMouseUp)
      document.body.style.cursor = "default"
      document.body.style.userSelect = "auto"
    }
  }, [isResizing])

  useEffect(() => {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, isCollapsed.toString())
  }, [isCollapsed])

  useEffect(() => {
    localStorage.setItem(ADMIN_OPEN_KEY, isAdminOpen.toString())
  }, [isAdminOpen])

  useEffect(() => {
    const handleSidebarEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ collapsed?: boolean }>).detail
      if (detail && typeof detail.collapsed === "boolean") {
        setIsCollapsed(detail.collapsed)
      } else {
        setIsCollapsed(localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true")
      }
    }
    window.addEventListener("sidebar-toggle", handleSidebarEvent as EventListener)
    return () => window.removeEventListener("sidebar-toggle", handleSidebarEvent as EventListener)
  }, [])

  return (
    <>
      {/* ── Mobile Top Navbar (< md) ─────────────────────────────────────── */}
      <header className="md:hidden sticky top-0 z-30 h-14 w-full border-b bg-white dark:bg-zinc-950 flex items-center justify-between px-3 gap-2">
        <Link to="/beranda" className="flex items-center gap-2.5 min-w-0">
          <img
            src="/favicon.svg"
            alt="Arsip Pintar"
            width={26}
            height={26}
            className="h-6.5 w-6.5 shrink-0"
          />
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              translate="no"
              className="notranslate font-semibold text-sm tracking-tight truncate text-zinc-900 dark:text-zinc-100"
            >
              Arsip Pintar
            </span>
            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700 shrink-0">
              {APP_VERSION}
            </span>
          </div>
        </Link>

        <button
          type="button"
          onClick={() => setIsMobileOpen((prev) => !prev)}
          className="h-9 w-9 flex items-center justify-center rounded-md border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 transition-colors shrink-0"
          aria-label={isMobileOpen ? "Tutup menu" : "Buka menu"}
        >
          {isMobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </header>

      {/* ── Mobile Drawer Overlay (< md) ─────────────────────────────────── */}
      {isMobileOpen && (
        <div
          className="md:hidden fixed inset-0 z-40 bg-black/40"
          onClick={() => setIsMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* ── Mobile Slide-in Drawer (< md) ────────────────────────────────── */}
      <aside
        className={`md:hidden fixed top-0 left-0 z-50 h-screen w-72 max-w-[85vw] border-r bg-white dark:bg-zinc-950 flex flex-col justify-between transition-transform duration-200 ease-out ${
          isMobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="h-14 border-b flex items-center justify-between px-3 gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src="/favicon.svg"
              alt="Arsip Pintar"
              width={26}
              height={26}
              className="h-6.5 w-6.5 shrink-0"
            />
            <span
              translate="no"
              className="notranslate font-semibold text-sm tracking-tight truncate text-zinc-900 dark:text-zinc-100"
            >
              Arsip Pintar
            </span>
            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700 shrink-0">
              {APP_VERSION}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setIsMobileOpen(false)}
            className="h-8 w-8 flex items-center justify-center rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 text-muted-foreground"
            aria-label="Tutup menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search menu mobile */}
        <div className="p-2.5 border-b border-zinc-100 dark:border-zinc-800/60 shrink-0">
          <div className="relative flex items-center">
            <Search className="absolute left-2.5 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
            <input
              type="text"
              placeholder="Cari menu..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-8 pl-8 pr-7 text-xs rounded-md bg-zinc-100/80 dark:bg-zinc-900 border border-transparent focus:border-zinc-300 dark:focus:border-zinc-700 focus:bg-background focus:outline-none transition-all placeholder:text-muted-foreground/70"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 space-y-4">
          {filteredMainItems.length > 0 && (
            <div className="space-y-0.5">
              <p className="px-2.5 pb-1 text-[10px] font-semibold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">
                Utama
              </p>
              {filteredMainItems.map((entry) => (
                <SidebarLink
                  key={entry.path}
                  entry={entry}
                  isActive={isActive}
                  isCollapsed={false}
                  onClick={() => setIsMobileOpen(false)}
                />
              ))}
            </div>
          )}

          {filteredAccessItems.length > 0 && (
            <div className="space-y-0.5">
              <p className="px-2.5 pb-1 text-[10px] font-semibold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">
                Integrasi &amp; Akses
              </p>
              {filteredAccessItems.map((entry) => (
                <SidebarLink
                  key={entry.path}
                  entry={entry}
                  isActive={isActive}
                  isCollapsed={false}
                  onClick={() => setIsMobileOpen(false)}
                />
              ))}
            </div>
          )}

          {showAdminMenu && filteredAdminItems.length > 0 && (
            <div className="space-y-0.5 pt-2 border-t border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setIsAdminOpen((o) => !o)}
                className="w-full px-2.5 py-1 flex items-center justify-between text-[10px] font-semibold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider hover:text-zinc-700 dark:hover:text-zinc-300 transition-colors"
              >
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="h-3 w-3" />
                  Admin
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-150 ${
                    isAdminOpen ? "rotate-0" : "-rotate-90"
                  }`}
                />
              </button>
              {isAdminOpen &&
                filteredAdminItems.map((entry) => (
                  <SidebarLink
                    key={entry.path}
                    entry={entry}
                    isActive={isActive}
                    isCollapsed={false}
                    onClick={() => setIsMobileOpen(false)}
                  />
                ))}
            </div>
          )}

          {q && !hasSearchMatch && (
            <p className="px-2.5 py-2 text-xs text-muted-foreground text-center">
              Tidak ada menu ditemukan.
            </p>
          )}
        </div>

        {/* Footer Mobile */}
        <div className="p-2.5 border-t bg-zinc-50/75 dark:bg-zinc-900/50 space-y-2.5 shrink-0">
          {quotaBytes > 0 && (
            <StorageBar usedBytes={usedBytes} quotaBytes={quotaBytes} pct={storagePct} isCollapsed={false} />
          )}

          <div className="flex flex-col gap-1">
            <LanguageToggle isCollapsed={false} />
            <ModeToggle isCollapsed={false} />
            <Link
              to="/settings"
              onClick={() => setIsMobileOpen(false)}
              className="h-8 w-full flex items-center gap-2.5 px-2.5 rounded-md text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/80 transition-colors"
            >
              <Settings className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
              <span className="truncate">Pengaturan</span>
            </Link>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-200/80 dark:border-zinc-800">
            <div className="flex items-center gap-2 min-w-0">
              <Avatar className="h-7 w-7 shrink-0">
                <AvatarFallback className="bg-zinc-900 text-zinc-50 dark:bg-zinc-100 dark:text-zinc-900 text-xs font-semibold">
                  {initialsFromName(user?.nama ?? "?")}
                </AvatarFallback>
              </Avatar>
              <div className="flex flex-col truncate leading-tight min-w-0">
                <span className="text-xs font-semibold truncate text-zinc-900 dark:text-zinc-100">
                  {user?.nama ?? "Pengguna"}
                </span>
                <span className="text-[10px] text-muted-foreground truncate">{user?.email}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setIsMobileOpen(false)
                setShowLogoutDialog(true)
              }}
              disabled={logoutMutation.isPending}
              className="h-8 w-8 shrink-0 flex items-center justify-center rounded-md text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
              title="Logout"
              aria-label="Logout"
            >
              {logoutMutation.isPending ? (
                <Spinner size="sm" showDots={false} />
              ) : (
                <LogOut className="h-4 w-4" />
              )}
            </button>
          </div>

          <p className="text-[10px] text-zinc-400 dark:text-zinc-500 text-center">
            {APP_SLOGAN}
          </p>
        </div>
      </aside>

      {/* ── Desktop Sidebar (>= md) ──────────────────────────────────────── */}
      <aside
        ref={sidebarRef}
        className={`hidden md:flex border-r bg-white dark:bg-zinc-950 flex-col justify-between h-screen sticky top-0 transition-[width] duration-200 ease-out z-20 select-none ${
          isCollapsed ? "w-16" : ""
        }`}
        style={{ width: isCollapsed ? "68px" : `${sidebarWidth}px` }}
      >
        {/* Header Brand ramping (h-14) */}
        <div className="h-14 border-b flex items-center justify-between px-3 gap-2 shrink-0">
          {!isCollapsed ? (
            <>
              <Link
                to="/beranda"
                className="flex items-center gap-2 min-w-0 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
                title={`Arsip Pintar ${APP_VERSION} — ${APP_SLOGAN}`}
              >
                <img
                  src="/favicon.svg"
                  alt="Arsip Pintar"
                  width={26}
                  height={26}
                  className="h-6.5 w-6.5 shrink-0"
                />
                <span
                  translate="no"
                  className="notranslate font-semibold text-sm tracking-tight truncate text-zinc-900 dark:text-zinc-100"
                >
                  Arsip Pintar
                </span>
                <span className="text-[9px] font-medium px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700 shrink-0">
                  {APP_VERSION}
                </span>
              </Link>
              <button
                type="button"
                className="h-7 w-7 flex items-center justify-center rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 text-muted-foreground transition-colors shrink-0"
                onClick={() => setIsCollapsed(true)}
                title="Tutup sidebar"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            </>
          ) : (
            <div className="w-full flex justify-center items-center">
              <button
                type="button"
                className="group relative h-9 w-9 flex items-center justify-center rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                onClick={() => setIsCollapsed(false)}
                title={`Buka sidebar — Arsip Pintar ${APP_VERSION}`}
              >
                <img
                  src="/favicon.svg"
                  alt="Arsip Pintar"
                  width={24}
                  height={24}
                  className="h-6 w-6 shrink-0"
                />
                <PanelLeftOpen className="h-4 w-4 absolute text-zinc-900 dark:text-zinc-100 opacity-0 transition-opacity duration-150 group-hover:opacity-100" />
              </button>
            </div>
          )}
        </div>

        {/* Search menu + shortcut Ctrl+K */}
        <div className="p-2.5 border-b border-zinc-100 dark:border-zinc-800/60 shrink-0">
          {!isCollapsed ? (
            <div className="relative flex items-center">
              <Search className="absolute left-2.5 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Cari menu..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-8 pl-8 pr-14 text-xs rounded-md bg-zinc-100/80 dark:bg-zinc-900 border border-transparent focus:border-zinc-300 dark:focus:border-zinc-700 focus:bg-background focus:outline-none transition-all placeholder:text-muted-foreground/70"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : (
                <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 hidden sm:inline-flex items-center justify-center gap-0.5 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2 py-1 text-[10px] font-medium leading-none text-zinc-500 dark:text-zinc-400">
                  <span>⌘</span>
                  <span>K</span>
                </kbd>
              )}
            </div>
          ) : (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => {
                  setIsCollapsed(false)
                  setTimeout(() => searchInputRef.current?.focus(), 120)
                }}
                className="h-8 w-8 flex items-center justify-center rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 text-muted-foreground transition-colors"
                title="Cari menu (Ctrl+K)"
              >
                <Search className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        {/* Navigation Groups */}
        <div className="flex-1 overflow-y-auto p-2.5 space-y-4">
          {filteredMainItems.length > 0 && (
            <div className="space-y-0.5">
              {!isCollapsed && (
                <p className="px-2.5 pb-1 text-[10px] font-semibold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">
                  Utama
                </p>
              )}
              {filteredMainItems.map((entry) => (
                <SidebarLink
                  key={entry.path}
                  entry={entry}
                  isActive={isActive}
                  isCollapsed={isCollapsed}
                />
              ))}
            </div>
          )}

          {filteredAccessItems.length > 0 && (
            <div className="space-y-0.5">
              {!isCollapsed ? (
                <p className="px-2.5 pb-1 text-[10px] font-semibold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">
                  Integrasi &amp; Akses
                </p>
              ) : (
                <div className="h-px bg-zinc-200 dark:bg-zinc-800 my-1.5 mx-1.5" />
              )}
              {filteredAccessItems.map((entry) => (
                <SidebarLink
                  key={entry.path}
                  entry={entry}
                  isActive={isActive}
                  isCollapsed={isCollapsed}
                />
              ))}
            </div>
          )}

          {showAdminMenu && filteredAdminItems.length > 0 && (
            <div className="space-y-0.5 pt-2 border-t border-zinc-200 dark:border-zinc-800">
              {!isCollapsed ? (
                <button
                  type="button"
                  onClick={() => setIsAdminOpen((o) => !o)}
                  className="w-full px-2.5 py-1 flex items-center justify-between text-[10px] font-semibold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider hover:text-zinc-700 dark:hover:text-zinc-300 transition-colors"
                >
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck className="h-3 w-3" />
                    Admin
                  </span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform duration-150 ${
                      isAdminOpen ? "rotate-0" : "-rotate-90"
                    }`}
                  />
                </button>
              ) : null}
              {(isCollapsed || isAdminOpen) &&
                filteredAdminItems.map((entry) => (
                  <SidebarLink
                    key={entry.path}
                    entry={entry}
                    isActive={isActive}
                    isCollapsed={isCollapsed}
                  />
                ))}
            </div>
          )}

          {q && !hasSearchMatch && !isCollapsed && (
            <p className="px-2.5 py-2 text-xs text-muted-foreground text-center">
              Tidak ada menu ditemukan.
            </p>
          )}
        </div>

        {/* Footer Desktop Ringkas: Storage Bar + Avatar Dropdown + Slogan */}
        <div className="p-2.5 border-t bg-zinc-50/75 dark:bg-zinc-900/40 space-y-2 shrink-0 flex flex-col">
          {quotaBytes > 0 && (
            <StorageBar
              usedBytes={usedBytes}
              quotaBytes={quotaBytes}
              pct={storagePct}
              isCollapsed={isCollapsed}
            />
          )}

          <DropdownMenu>
            <DropdownMenuTrigger
              className={`w-full h-11 flex items-center rounded-lg ${
                isCollapsed ? "justify-center px-0" : "justify-between px-2"
              } hover:bg-white dark:hover:bg-zinc-800 border border-transparent hover:border-zinc-200 dark:hover:border-zinc-700 transition-colors outline-none`}
              title={isCollapsed ? `${user?.nama ?? "Pengguna"} (${user?.email ?? ""})` : undefined}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Avatar className="h-7 w-7 shrink-0">
                  <AvatarFallback className="bg-zinc-900 text-zinc-50 dark:bg-zinc-100 dark:text-zinc-900 text-xs font-semibold">
                    {initialsFromName(user?.nama ?? "?")}
                  </AvatarFallback>
                </Avatar>
                {!isCollapsed && (
                  <div className="flex flex-col text-left truncate leading-tight min-w-0">
                    <span className="text-xs font-semibold truncate text-zinc-900 dark:text-zinc-100">
                      {user?.nama ?? "Pengguna"}
                    </span>
                    <span className="text-[10px] text-muted-foreground truncate">
                      {user?.email}
                    </span>
                  </div>
                )}
              </div>
              {!isCollapsed && (
                <ChevronsUpDown className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
              )}
            </DropdownMenuTrigger>

            <DropdownMenuContent side="right" align="end" className="w-60 p-1.5 space-y-1">
              <DropdownMenuGroup>
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground px-2 py-1 truncate">
                  {user?.email}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => navigate("/profil")}
                  className="cursor-pointer text-xs"
                >
                  <UserCircle className="mr-2 h-4 w-4" /> Profil
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => navigate("/kunci")}
                  className="cursor-pointer text-xs"
                >
                  <KeyRound className="mr-2 h-4 w-4" /> Kunci API
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => navigate("/settings")}
                  className="cursor-pointer text-xs"
                >
                  <Settings className="mr-2 h-4 w-4" /> Pengaturan
                </DropdownMenuItem>
              </DropdownMenuGroup>

              <DropdownMenuSeparator />

              <div className="px-1 py-0.5 space-y-1">
                <LanguageToggle isCollapsed={false} />
                <ModeToggle isCollapsed={false} />
              </div>

              <DropdownMenuSeparator />

              <DropdownMenuItem
                onClick={() => setShowLogoutDialog(true)}
                disabled={logoutMutation.isPending}
                className="cursor-pointer text-xs text-red-600 focus:text-red-700 focus:bg-red-50 dark:focus:bg-red-950/40"
              >
                <LogOut className="mr-2 h-4 w-4" />
                {logoutMutation.isPending ? "Memproses..." : "Logout"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {!isCollapsed && (
            <p className="text-[10px] text-zinc-400 dark:text-zinc-500 text-center truncate px-1">
              {APP_SLOGAN}
            </p>
          )}
        </div>
      </aside>

      {/* Resize handle khusus desktop */}
      <div
        className="hidden md:block w-1 bg-transparent hover:bg-zinc-300 dark:hover:bg-zinc-700 cursor-col-resize active:bg-zinc-400 transition-colors z-20"
        onMouseDown={() => setIsResizing(true)}
      />

      <Dialog open={showLogoutDialog} onOpenChange={setShowLogoutDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Logout</DialogTitle>
            <DialogDescription>
              Anda akan keluar dari sesi aktif. Token JWT akan dihapus dari browser.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowLogoutDialog(false)}>
              Batal
            </Button>
            <Button
              className="bg-red-600 hover:bg-red-700 text-white"
              onClick={handleLogout}
            >
              Ya, Logout
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function StorageBar({
  usedBytes,
  quotaBytes,
  pct,
  isCollapsed,
}: {
  usedBytes: number
  quotaBytes: number
  pct: number
  isCollapsed: boolean
}) {
  if (isCollapsed) {
    return (
      <Link
        to="/beranda"
        className="h-8 w-full flex items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
        title={`Penyimpanan: ${formatBytes(usedBytes)} / ${formatBytes(quotaBytes)} (${pct}%)`}
      >
        <HardDrive className="h-4 w-4" />
      </Link>
    )
  }

  return (
    <div className="px-2 py-1.5 rounded-lg border border-zinc-200/70 dark:border-zinc-800 bg-white/70 dark:bg-zinc-950/60 space-y-1.5">
      <div className="flex items-center justify-between text-[10px]">
        <span className="inline-flex items-center gap-1 font-medium text-zinc-600 dark:text-zinc-300">
          <HardDrive className="h-3 w-3 text-zinc-400" />
          Penyimpanan
        </span>
        <span className="tabular-nums text-zinc-500 dark:text-zinc-400">{pct}%</span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
        <div
          className="h-full rounded-full bg-zinc-900 dark:bg-zinc-100 transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="text-[10px] text-muted-foreground tabular-nums">
        {formatBytes(usedBytes)} / {formatBytes(quotaBytes)}
      </p>
    </div>
  )
}

function SidebarLink({
  entry,
  isActive,
  isCollapsed,
  onClick,
}: {
  entry: NavEntry
  isActive: (path: string) => boolean
  isCollapsed: boolean
  onClick?: () => void
}) {
  const Icon = entry.icon
  const active = isActive(entry.path)
  return (
    <Link
      to={entry.path}
      onClick={onClick}
      className={`relative w-full h-9 flex items-center rounded-md text-sm transition-colors ${
        active
          ? "bg-zinc-900 text-zinc-50 dark:bg-zinc-100 dark:text-zinc-900 font-medium shadow-xs"
          : "text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-50"
      } ${isCollapsed ? "justify-center px-0" : "justify-between px-2.5"}`}
      title={isCollapsed ? entry.label : undefined}
    >
      <span className={`flex items-center min-w-0 ${isCollapsed ? "" : "gap-2.5"}`}>
        <Icon className="h-4 w-4 shrink-0" />
        {!isCollapsed && <span className="truncate">{entry.label}</span>}
      </span>

      {entry.badge !== undefined && entry.badge > 0 && !isCollapsed && (
        <span
          className={`inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full text-[10px] font-semibold tabular-nums ${
            active
              ? "bg-zinc-700 text-zinc-100 dark:bg-zinc-300 dark:text-zinc-900"
              : "bg-zinc-200 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200"
          }`}
        >
          {entry.badge}
        </span>
      )}

      {entry.badge !== undefined && entry.badge > 0 && isCollapsed && (
        <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-zinc-900 dark:bg-zinc-100" />
      )}
    </Link>
  )
}
