import { createElement, isValidElement, type ComponentType, type ReactNode } from "react"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { cn } from "@/lib/utils"

export interface BreadcrumbItemDef {
  label: string
  href?: string
}

interface PageHeaderProps {
  /** Optional. Kalau tidak diisi, breadcrumb tidak ditampilkan. */
  breadcrumbs?: BreadcrumbItemDef[]
  title: string
  description?: string
  /** Alias untuk `description` agar kompatibel dengan panggilan `subtitle=`. */
  subtitle?: string
  actions?: ReactNode
  /**
   * Bisa berupa komponen ikon (mis. `LayoutDashboard` dari lucide-react,
   * otomatis di-render dengan ukuran default) atau ReactNode yang sudah
   * di-render (`<MyIcon />`).
   */
  icon?: ComponentType<{ className?: string }> | ReactNode
  className?: string
}

/**
 * Tipe objek React yang merepresentasikan sebuah komponen lewat forwardRef
 * atau memo. Mereka adalah objek biasa dengan field `$$typeof` (Symbol)
 * dan `render` (function), sehingga tidak bisa langsung di-render sebagai
 * JSX child.
 */
type ComponentDescriptor =
  | { $$typeof: symbol; render: ComponentType<{ className?: string }>; displayName?: string }
  | { $$typeof: symbol; type: ComponentType<{ className?: string }>; displayName?: string }

function isComponentDescriptor(value: unknown): value is ComponentDescriptor {
  if (!value || typeof value !== "object") return false
  const obj = value as Record<string | symbol, unknown>
  const tag = obj.$$typeof
  return (
    typeof tag === "symbol" &&
    ("render" in obj || "type" in obj)
  )
}

function renderIcon(IconProp: ComponentType<{ className?: string }> | ReactNode) {
  // Sudah berupa elemen React (mis. <Sparkles />) → render apa adanya.
  if (isValidElement(IconProp)) return IconProp
  // Komponen fungsi biasa.
  if (typeof IconProp === "function") {
    return createElement(IconProp as ComponentType<{ className?: string }>, {
      className: "h-7 w-7",
    })
  }
  // forwardRef / memo descriptor (Lucide icons pakai forwardRef → object).
  if (isComponentDescriptor(IconProp)) {
    const inner =
      typeof (IconProp as { render?: unknown }).render === "function"
        ? (IconProp as unknown as { render: ComponentType<{ className?: string }> }).render
        : (IconProp as unknown as { type: ComponentType<{ className?: string }> }).type
    return createElement(inner, { className: "h-7 w-7" })
  }
  // Fallback: biarkan React yang render (string / number / dsb.).
  return IconProp as ReactNode
}

export function PageHeader({
  breadcrumbs,
  title,
  description,
  subtitle,
  actions,
  icon: IconProp,
  className,
}: PageHeaderProps) {
  const desc = description ?? subtitle
  return (
    <header className={cn("flex flex-col gap-2", className)}>
      {breadcrumbs && breadcrumbs.length > 0 && (
        <Breadcrumb>
          <BreadcrumbList>
            {breadcrumbs.map((bc, i) => {
              const isLast = i === breadcrumbs.length - 1
              return (
                <span key={`${bc.label}-${i}`} className="inline-flex items-center">
                  {i > 0 && <BreadcrumbSeparator />}
                  <BreadcrumbItem>
                    {isLast || !bc.href ? (
                      <BreadcrumbPage>{bc.label}</BreadcrumbPage>
                    ) : (
                      <BreadcrumbLink href={bc.href}>{bc.label}</BreadcrumbLink>
                    )}
                  </BreadcrumbItem>
                </span>
              )
            })}
          </BreadcrumbList>
        </Breadcrumb>
      )}

      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          {IconProp && (
            <div className="text-primary shrink-0">{renderIcon(IconProp)}</div>
          )}
          <div>
            <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
              {title}
            </h1>
            {desc && (
              <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
                {desc}
              </p>
            )}
          </div>
        </div>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </div>
    </header>
  )
}
