import { Spinner } from "@/components/Spinner"
import { cn } from "@/lib/utils"

interface LoadingOverlayProps {
  label?: string
  className?: string
}

export function LoadingOverlay({ label, className }: LoadingOverlayProps) {
  return (
    <div
      className={cn(
        "flex items-center justify-center py-14 px-4 w-full",
        className,
      )}
    >
      <div className="flex flex-col items-center justify-center rounded-2xl border border-zinc-200/70 dark:border-zinc-800/80 bg-white/70 dark:bg-zinc-950/60 px-8 py-6">
        <Spinner size="md" label={label} />
      </div>
    </div>
  )
}
