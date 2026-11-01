import { useEffect, useRef } from "react"

/**
 * Titik-titik halus di latar belakang yang bereaksi terhadap posisi kursor.
 * Murni dekoratif (aria-hidden), tidak mengubah palet warna — memakai
 * currentColor lewat class text-* agar mengikuti tema (light/dark) yang sudah ada.
 */
export default function MouseDotGrid() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const mouseRef = useRef({ x: -9999, y: -9999 })

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    const container = canvas.parentElement
    if (!container) return

    let dots: { x: number; y: number }[] = []
    const spacing = 28
    const maxDist = 140
    const baseRadius = 1.1
    const maxRadius = 2.6

    let width = 0
    let height = 0
    let dpr = Math.min(window.devicePixelRatio || 1, 2)

    const isDark = () => document.documentElement.classList.contains("dark")

    const resize = () => {
      const rect = container.getBoundingClientRect()
      width = rect.width
      height = rect.height
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = width * dpr
      canvas.height = height * dpr
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      dots = []
      const cols = Math.ceil(width / spacing) + 1
      const rows = Math.ceil(height / spacing) + 1
      const offsetX = (width - (cols - 1) * spacing) / 2
      const offsetY = (height - (rows - 1) * spacing) / 2
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          dots.push({ x: offsetX + c * spacing, y: offsetY + r * spacing })
        }
      }
    }

    let rafId = 0
    const render = () => {
      ctx.clearRect(0, 0, width, height)
      const { x: mx, y: my } = mouseRef.current
      const dotColor = isDark() ? "148, 163, 184" : "100, 116, 139" // slate-400 / slate-500

      for (const dot of dots) {
        const dx = dot.x - mx
        const dy = dot.y - my
        const dist = Math.sqrt(dx * dx + dy * dy)
        const t = Math.max(0, 1 - dist / maxDist)
        const radius = baseRadius + (maxRadius - baseRadius) * t
        const alpha = 0.18 + 0.55 * t

        ctx.beginPath()
        ctx.arc(dot.x, dot.y, radius, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(${dotColor}, ${alpha})`
        ctx.fill()
      }

      rafId = requestAnimationFrame(render)
    }

    const handlePointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect()
      mouseRef.current = { x: e.clientX - rect.left, y: e.clientY - rect.top }
    }
    const handlePointerLeave = () => {
      mouseRef.current = { x: -9999, y: -9999 }
    }

    resize()
    render()

    const ro = new ResizeObserver(resize)
    ro.observe(container)
    container.addEventListener("pointermove", handlePointerMove)
    container.addEventListener("pointerleave", handlePointerLeave)

    return () => {
      cancelAnimationFrame(rafId)
      ro.disconnect()
      container.removeEventListener("pointermove", handlePointerMove)
      container.removeEventListener("pointerleave", handlePointerLeave)
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  )
}