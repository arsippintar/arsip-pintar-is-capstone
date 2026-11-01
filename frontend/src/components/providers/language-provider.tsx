import { createContext, useContext, useState, useEffect } from "react"
import type { ReactNode } from "react"

export type Language = "id" | "en"

const translations = {
  id: {
    dashboard: "Dashboard",
    overview: "Ringkasan",
    labManagement: "Manajemen Lab",
    labFacilities: "Fasilitas Lab",
    reservationSchedule: "Jadwal Reservasi",
    nodesHardware: "Perangkat & Node",
    accessUsers: "Akses & Pengguna",
    userData: "Data Pengguna",
    ssoClients: "SSO Clients",
    system: "Sistem",
    activityLogs: "Log Aktivitas",
    settings: "Pengaturan",
    themeMode: "Tema Tampilan",
    language: "Bahasa",
    logout: "Keluar",
  },
  en: {
    dashboard: "Dashboard",
    overview: "Overview",
    labManagement: "Lab Management",
    labFacilities: "Lab Facilities",
    reservationSchedule: "Reservation Schedule",
    nodesHardware: "Devices & Nodes",
    accessUsers: "Access & Users",
    userData: "User Data",
    ssoClients: "SSO Clients",
    system: "System",
    activityLogs: "Activity Logs",
    settings: "Settings",
    themeMode: "Theme Mode",
    language: "Language",
    logout: "Logout",
  },
} as const

interface LanguageContextType {
  language: Language
  setLanguage: (lang: Language) => void
  t: (key: keyof typeof translations["id"]) => string
}

const LANGUAGE_KEY = "onegate-ui-lang"

const LanguageContext = createContext<LanguageContextType>({
  language: "id",
  setLanguage: () => {},
  t: (key) => translations["id"][key] || key,
})

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(
    () => (localStorage.getItem(LANGUAGE_KEY) as Language) || "id"
  )

  const setLanguage = (lang: Language) => {
    setLanguageState(lang)
    localStorage.setItem(LANGUAGE_KEY, lang)
    document.documentElement.lang = lang
  }

  useEffect(() => {
    document.documentElement.lang = language
  }, [language])

  const t = (key: keyof typeof translations["id"]) => {
    return translations[language][key] || translations["id"][key] || key
  }

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  )
}

export const useLanguage = () => useContext(LanguageContext)