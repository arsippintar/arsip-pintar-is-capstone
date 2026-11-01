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
        "flex items-center justify-center py-12 w-full",
        className
      )}
    >
      <Spinner size="md" label={label} />
    </div>
  )
}
