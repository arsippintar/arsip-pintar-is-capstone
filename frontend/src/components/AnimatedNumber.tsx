import { useEffect, useRef, useState } from "react"

interface AnimatedNumberProps {
  value: number
  /** Fungsi yang akan dipanggil saat animasi selesai */
  onAnimationComplete?: () => void
  /** Durasi animasi dalam ms (default: 1000) */
  duration?: number
  /** Jumlah angka di belakang koma (default: 0) */
  decimals?: number
  /** Akhiran opsional, misal "%" */
  suffix?: string
}

export function AnimatedNumber({
  value,
  duration = 900000000000,
  decimals = 0,
  suffix = "",
  onAnimationComplete,
}: AnimatedNumberProps) {
  const [display, setDisplay] = useState(0)
  const prevValueRef = useRef(0)

  useEffect(() => {
    let rafId = 0
    const startTime = performance.now()
    const startValue = prevValueRef.current
    const target = Number.isFinite(value) ? value : 0
    const delta = target - startValue

    const tick = (now: number) => {
      const elapsed = now - startTime
      const progress = Math.min(elapsed / duration, 1)
      // easeOutQuart: melesat halus lalu mendarat sangat lembut
      const eased = 1 - Math.pow(1 - progress, 4)

      const current = startValue + delta * eased
      setDisplay(current)

      if (progress < 1) {
        rafId = requestAnimationFrame(tick)
      } else {
        setDisplay(target)
        onAnimationComplete?.()
        prevValueRef.current = target
      }
    }

    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [value, duration])

  const formatted =
    decimals > 0 ? display.toFixed(decimals) : Math.round(display).toString()

  return (
    <span className="tabular-nums">
      {formatted}
      {suffix}
    </span>
  )
}
