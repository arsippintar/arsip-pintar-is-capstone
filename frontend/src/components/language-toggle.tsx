"use client"

import { useEffect } from "react"
import { Globe, Check } from "lucide-react"
import { useLanguage } from "@/components/providers/language-provider"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

// Deklarasi global Google Translate object
declare global {
  interface Window {
    googleTranslateElementInit?: () => void
    google?: any
  }
}

export function LanguageToggle({ isCollapsed = false }: { isCollapsed?: boolean }) {
  const { language, setLanguage } = useLanguage()

  // Inisialisasi Script Google Translate sekali saat mount
  useEffect(() => {
    // Fungsi inisialisasi Translate element tersembunyi
    window.googleTranslateElementInit = () => {
      if (window.google?.translate) {
        new window.google.translate.TranslateElement(
          {
            pageLanguage: "id", // Ganti dengan bahasa default aplikasi Anda (misal 'id' atau 'en')
            includedLanguages: "id,en",
            autoDisplay: false,
          },
          "google_translate_element"
        )
      }
    }

    // Tambahkan script Google Translate jika belum ada
    if (!document.getElementById("google-translate-script")) {
      const script = document.createElement("script")
      script.id = "google-translate-script"
      script.src = "//translate.google.com/translate_a/element.js?cb=googleTranslateElementInit"
      script.async = true
      document.body.appendChild(script)
    }
  }, [])

  // Fungsi sinkronisasi dengan Google Translate menggunakan cookie standar googtrans
  const triggerGoogleTranslate = (lang: "id" | "en") => {
    // Format cookie Google Translate: /bahasa_asal/bahasa_tujuan
    const cookieValue = `/auto/${lang}`
    const domain = window.location.hostname

    document.cookie = `googtrans=${cookieValue}; path=/;`
    document.cookie = `googtrans=${cookieValue}; path=/; domain=${domain};`

    // Pemicu select internal Google Translate jika element dropdown bawaan sudah ter-render
    const selectElem = document.querySelector(".goog-te-combo") as HTMLSelectElement | null
    if (selectElem) {
      selectElem.value = lang
      selectElem.dispatchEvent(new Event("change"))
    } else {
      // Reload halaman otomatis agar Google Translate memproses cookie baru jika element belum siap
      window.location.reload()
    }
  }

  const handleSelect = (lang: "id" | "en") => {
    setLanguage(lang)
    triggerGoogleTranslate(lang)
  }

  return (
    <>
      {/* Container tersembunyi untuk engine Google Translate */}
      <div id="google_translate_element" className="hidden" style={{ display: "none" }} />

      <DropdownMenu modal={false}>
        <DropdownMenuTrigger
          className={`w-full flex items-center rounded-lg text-xs font-medium transition-colors border border-transparent hover:border-zinc-200 dark:hover:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800/80 text-zinc-700 dark:text-zinc-300 ${
            isCollapsed ? "h-9 justify-center px-0" : "h-9 justify-start px-2.5 gap-2.5"
          }`}
          title="Ganti Bahasa / Change Language"
        >
          <Globe className="h-4 w-4 shrink-0 text-zinc-500 dark:text-zinc-400" />
          {!isCollapsed && (
            <span className="truncate flex-1 text-left">
              {language === "id" ? "Bahasa Indonesia" : "English (US)"}
            </span>
          )}
        </DropdownMenuTrigger>

        <DropdownMenuContent
          side={isCollapsed ? "right" : "top"}
          align="start"
          className="w-48 mb-1.5 z-[100]"
        >
          <DropdownMenuItem
            onMouseDown={(e) => {
              e.preventDefault()
              handleSelect("id")
            }}
            onSelect={() => handleSelect("id")}
            className="flex items-center justify-between cursor-pointer text-xs select-none"
          >
            <div className="flex items-center gap-2">
              <span className="font-semibold text-[11px] bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 rounded">
                ID
              </span>
              <span>Bahasa Indonesia</span>
            </div>
            {language === "id" && <Check className="h-3.5 w-3.5 text-primary" />}
          </DropdownMenuItem>

          <DropdownMenuItem
            onMouseDown={(e) => {
              e.preventDefault()
              handleSelect("en")
            }}
            onSelect={() => handleSelect("en")}
            className="flex items-center justify-between cursor-pointer text-xs select-none"
          >
            <div className="flex items-center gap-2">
              <span className="font-semibold text-[11px] bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 rounded">
                EN
              </span>
              <span>English</span>
            </div>
            {language === "en" && <Check className="h-3.5 w-3.5 text-primary" />}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}