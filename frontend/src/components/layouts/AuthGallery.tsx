import { useCallback, useEffect, useRef, useState } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"

export interface AuthGallerySlide {
  /** Bisa berupa path lokal (mis. "/images/gallery-1.jpg") atau URL penuh (https://...) */
  src: string
  alt?: string
  caption?: string
}

interface AuthGalleryProps {
  slides: AuthGallerySlide[]
  /** Interval auto-play dalam ms. Set 0 untuk mematikan auto-play. Default 5000. */
  autoPlayInterval?: number
}

/**
 * Galeri slide gambar yang bisa diinteraksikan user: panah kiri/kanan,
 * dot navigasi, swipe di layar sentuh, dan auto-play yang berhenti
 * sementara saat user berinteraksi.
 */
export default function AuthGallery({ slides, autoPlayInterval = 5000 }: AuthGalleryProps) {
  const [index, setIndex] = useState(0)
  const [isPaused, setIsPaused] = useState(false)
  const touchStartX = useRef<number | null>(null)

  const total = slides.length

  const goTo = useCallback(
    (i: number) => {
      if (total === 0) return
      setIndex(((i % total) + total) % total)
    },
    [total]
  )

  const next = useCallback(() => goTo(index + 1), [goTo, index])
  const prev = useCallback(() => goTo(index - 1), [goTo, index])

  useEffect(() => {
    if (autoPlayInterval <= 0 || isPaused || total <= 1) return
    const id = setInterval(() => {
      setIndex((i) => (i + 1) % total)
    }, autoPlayInterval)
    return () => clearInterval(id)
  }, [autoPlayInterval, isPaused, total])

  const onTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX
  }
  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return
    const delta = e.changedTouches[0].clientX - touchStartX.current
    const threshold = 40
    if (delta > threshold) prev()
    else if (delta < -threshold) next()
    touchStartX.current = null
  }

  if (total === 0) return null

  return (
    <div
      className="group relative h-full w-full select-none overflow-hidden"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      role="region"
      aria-roledescription="carousel"
      aria-label="Galeri gambar"
    >
      {slides.map((slide, i) => (
        <div
          key={slide.src + i}
          className="absolute inset-0 transition-[opacity,transform] duration-[1400ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{
            opacity: i === index ? 1 : 0,
            transform: i === index ? "scale(1)" : "scale(1.06)",
            pointerEvents: i === index ? "auto" : "none",
          }}
          aria-hidden={i !== index}
        >
          <img
            src={slide.src}
            alt={slide.alt ?? `Slide ${i + 1}`}
            className="h-full w-full object-cover"
            draggable={false}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent" />
          {slide.caption && (
            <p
              className="absolute bottom-16 left-8 right-8 text-lg font-medium text-white drop-shadow-sm transition-[opacity,transform] duration-[900ms] ease-out"
              style={{
                opacity: i === index ? 1 : 0,
                transform: i === index ? "translateY(0)" : "translateY(8px)",
                transitionDelay: i === index ? "200ms" : "0ms",
              }}
            >
              {slide.caption}
            </p>
          )}
        </div>
      ))}

      {total > 1 && (
        <>
          <button
            type="button"
            onClick={prev}
            aria-label="Gambar sebelumnya"
            className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-black/30 p-2 text-white opacity-0 backdrop-blur-sm transition-opacity duration-200 hover:bg-black/50 group-hover:opacity-100 focus-visible:opacity-100"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={next}
            aria-label="Gambar berikutnya"
            className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-black/30 p-2 text-white opacity-0 backdrop-blur-sm transition-opacity duration-200 hover:bg-black/50 group-hover:opacity-100 focus-visible:opacity-100"
          >
            <ChevronRight className="h-5 w-5" />
          </button>

          <div className="absolute bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-2">
            {slides.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => goTo(i)}
                aria-label={`Ke slide ${i + 1}`}
                aria-current={i === index}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  i === index ? "w-6 bg-white" : "w-1.5 bg-white/50 hover:bg-white/80"
                }`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  )
}