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
  breadcrumbs?: BreadcrumbItemDef[]
  title: string
  description?: string
  subtitle?: string
  actions?: ReactNode
  icon?: ComponentType<{ className?: string }> | ReactNode
  className?: string
}

type ComponentDescriptor =
  | { $$typeof: symbol; render: ComponentType<{ className?: string }>; displayName?: string }
  | { $$typeof: symbol; type: ComponentType<{ className?: string }>; displayName?: string }

function isComponentDescriptor(value: unknown): value is ComponentDescriptor {
  if (!value || typeof value !== "object") return false
  const obj = value as Record<string | symbol, unknown>
  const tag = obj.$$typeof
  return typeof tag === "symbol" && ("render" in obj || "type" in obj)
}

function renderIcon(IconProp: ComponentType<{ className?: string }> | ReactNode) {
  if (isValidElement(IconProp)) return IconProp
  if (typeof IconProp === "function") {
    return createElement(IconProp as ComponentType<{ className?: string }>, {
      className: "h-5 w-5",
    })
  }
  if (isComponentDescriptor(IconProp)) {
    const inner =
      typeof (IconProp as { render?: unknown }).render === "function"
        ? (IconProp as unknown as { render: ComponentType<{ className?: string }> }).render
        : (IconProp as unknown as { type: ComponentType<{ className?: string }> }).type
    return createElement(inner, { className: "h-5 w-5" })
  }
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
    <header
      className={cn(
        "flex flex-col gap-2.5 pb-4 border-b border-zinc-200/80 dark:border-zinc-800/80",
        className,
      )}
    >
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
                      <BreadcrumbPage className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                        {bc.label}
                      </BreadcrumbPage>
                    ) : (
                      <BreadcrumbLink
                        href={bc.href}
                        className="text-xs text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                      >
                        {bc.label}
                      </BreadcrumbLink>
                    )}
                  </BreadcrumbItem>
                </span>
              )
            })}
          </BreadcrumbList>
        </Breadcrumb>
      )}

      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3.5 min-w-0">
          {IconProp && (
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 shrink-0">
              {renderIcon(IconProp)}
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 truncate">
              {title}
            </h1>
            {desc && (
              <p className="text-xs md:text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
                {desc}
              </p>
            )}
          </div>
        </div>
        {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
      </div>
    </header>
  )
}
