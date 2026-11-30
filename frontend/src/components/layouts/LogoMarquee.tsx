interface LogoItem {
  src: string
  alt: string
}

interface LogoMarqueeProps {
  logos?: LogoItem[]
  /** Durasi satu putaran penuh dalam detik. Default 28s. */
  durationSeconds?: number
}

const defaultLogos: LogoItem[] = [
  { src: "https://arsippintar.sinflab.my.id/favicon.svg", alt: "" },
  { src: "https://uinsa.ac.id/wp-content/uploads/2022/01/Universitas-Islam-negeri-UIN-Sunan-Ampel-Logo-4.png", alt: "UIN Sunan Ampel Surabaya" },
  { src: "https://arsippintar.sinflab.my.id/favicon.svg", alt: "" },
  { src: "https://uinsa.ac.id/wp-content/uploads/2025/11/sinf-high-resolution-logo-color-on-transparent-background.png", alt: "Laboratorium FST UINSA" },
  { src: "https://arsippintar.sinflab.my.id/favicon.svg", alt: "" },
  { src: "https://uinsa.ac.id/wp-content/uploads/2025/11/sinf-high-resolution-logo-color-on-transparent-background.png", alt: "Sistem Informasi UINSA" },
]

/**
 * Banner logo kampus nasional & internasional yang berjalan (marquee)
 * dari kiri ke kanan secara looping tanpa henti. Statis (bukan slide
 * interaktif) — murni dekoratif untuk menunjukkan afiliasi/mitra.
 */
export default function LogoMarquee({ logos = defaultLogos, durationSeconds = 28 }: LogoMarqueeProps) {
  // Digandakan agar animasi loop terlihat mulus tanpa jeda/lompatan.
  const track = [...logos, ...logos]

  return (
    <div
      className="relative w-full overflow-hidden py-3 [mask-image:linear-gradient(to_right,transparent,black_10%,black_90%,transparent)]"
      role="group"
      aria-label="Logo kampus mitra, nasional dan internasional"
    >
      <div
        className="flex w-max items-center gap-10 animate-[logo-marquee_var(--marquee-duration)_linear_infinite]"
        style={{ ["--marquee-duration" as string]: `${durationSeconds}s` }}
      >
        {track.map((logo, i) => (
          <img
            key={`${logo.alt}-${i}`}
            src={logo.src}
            alt={logo.alt}
            title={logo.alt}
            className="h-8 w-auto shrink-0 object-contain opacity-70 grayscale transition-opacity duration-200 hover:opacity-100 hover:grayscale-0 dark:invert dark:opacity-60 dark:hover:opacity-90 dark:hover:invert-0"
            draggable={false}
            loading="lazy"
          />
        ))}
      </div>

      <style>{`
        @keyframes logo-marquee {
          from { transform: translateX(0%); }
          to { transform: translateX(-50%); }
        }
        @media (prefers-reduced-motion: reduce) {
          .animate-\\[logo-marquee_var\\(--marquee-duration\\)_linear_infinite\\] {
            animation: none;
          }
        }
      `}</style>
    </div>
  )
}