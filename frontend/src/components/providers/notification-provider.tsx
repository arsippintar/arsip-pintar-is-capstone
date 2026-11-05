import { createContext, useContext, useState, useRef, useEffect } from "react"
import type { ReactNode } from "react"
import { ShieldAlert, AlertTriangle, Info, Volume2, Square, X } from "lucide-react"
import { Button } from "@/components/ui/button"

export interface AudioPreset {
  id: string
  name: string
  url: string
  type: "info" | "warning" | "danger"
  desc: string
  isCustom?: boolean
}

export interface ActiveAlert {
  id: string
  title: string
  message: string
  severity: "info" | "warning" | "danger"
  soundMode: "3s" | "full"
  targetUsers?: string[]
  violationType?: string
  timestamp: string
  hideStopButton?: boolean
  audioUrl?: string // URL suara yang digunakan saat trigger
}

interface NotificationContextType {
  activeAlert: ActiveAlert | null
  isPlaying: boolean
  triggerNotification: (
    alert: Omit<ActiveAlert, "id" | "timestamp" | "audioUrl">,
    audioUrl: string
  ) => void
  stopAllAudio: () => void
  presets: AudioPreset[]
  addPreset: (preset: Omit<AudioPreset, "id" | "isCustom">) => void
  updatePreset: (id: string, preset: Partial<AudioPreset>) => void
  deletePreset: (id: string) => void
  alertHistory: ActiveAlert[]
  clearHistory: () => void
}

const DEFAULT_PRESETS: AudioPreset[] = [
  {
    id: "info-chime",
    name: "Pengumuman / Normal Chime",
    type: "info",
    url: "https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3",
    desc: "Nada santai untuk informasi jam lab",
  },
  {
    id: "warn-pulse",
    name: "Peringatan Waktu / Pelanggaran",
    type: "warning",
    url: "https://assets.mixkit.co/active_storage/sfx/2874/2874-preview.mp3",
    desc: "Nada peringatan sesi habis atau larangan",
  },
  {
    id: "danger-siren",
    name: "Pelanggaran Berat / Alarm Keamanan",
    type: "danger",
    url: "https://assets.mixkit.co/active_storage/sfx/1000/1000-preview.mp3",
    desc: "Sirine darurat instalasi ilegal/merusak hardware",
  },
  {
    id: "critical-buzzer",
    name: "Buzzer Teguran Keras",
    type: "danger",
    url: "https://assets.mixkit.co/active_storage/sfx/997/997-preview.mp3",
    desc: "Buzzer loop tak terhingga",
  },
]

const NotificationContext = createContext<NotificationContextType | null>(null)
const PRESETS_STORAGE_KEY = "onegate_custom_audio_presets"
const HISTORY_STORAGE_KEY = "onegate_alert_history"

export function NotificationProvider({ children }: { children: ReactNode }) {
  const [presets, setPresets] = useState<AudioPreset[]>(() => {
    const saved = localStorage.getItem(PRESETS_STORAGE_KEY)
    return saved ? JSON.parse(saved) : DEFAULT_PRESETS
  })

  const [alertHistory, setAlertHistory] = useState<ActiveAlert[]>(() => {
    const saved = localStorage.getItem(HISTORY_STORAGE_KEY)
    return saved ? JSON.parse(saved) : []
  })

  const [activeAlert, setActiveAlert] = useState<ActiveAlert | null>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [ytUrl, setYtUrl] = useState<string | null>(null)

  const audioRef = useRef<HTMLAudioElement | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets)), [presets])
  useEffect(() => localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(alertHistory)), [alertHistory])

  const addPreset = (data: Omit<AudioPreset, "id" | "isCustom">) =>
    setPresets((prev) => [{ ...data, id: "custom-" + Date.now(), isCustom: true }, ...prev])
  const updatePreset = (id: string, updated: Partial<AudioPreset>) =>
    setPresets((prev) => prev.map((p) => (p.id === id ? { ...p, ...updated } : p)))
  const deletePreset = (id: string) => setPresets((prev) => prev.filter((p) => p.id !== id))
  const clearHistory = () => setAlertHistory([])

  const isYouTubeUrl = (url: string) => url.includes("youtube.com") || url.includes("youtu.be")
  const getYouTubeEmbedUrl = (url: string) => {
    let videoId = ""
    if (url.includes("youtu.be/")) videoId = url.split("youtu.be/")[1]?.split("?")[0] || ""
    else if (url.includes("watch?v=")) videoId = url.split("watch?v=")[1]?.split("&")[0] || ""
    return videoId ? `https://www.youtube.com/embed/${videoId}?autoplay=1&enablejsapi=1` : ""
  }

  const stopAllAudio = () => {
    if (timerRef.current) clearTimeout(timerRef.current)
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.currentTime = 0
    }
    setYtUrl(null)
    setIsPlaying(false)
  }

  const triggerNotification = (
    alertData: Omit<ActiveAlert, "id" | "timestamp" | "audioUrl">,
    audioUrl: string
  ) => {
    stopAllAudio()
    const newAlert: ActiveAlert = {
      ...alertData,
      id: "alert-" + Date.now(),
      audioUrl,
      timestamp: new Date().toLocaleString("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
    }
    setActiveAlert(newAlert)
    setAlertHistory((prev) => [newAlert, ...prev])
    setIsPlaying(true)

    if (isYouTubeUrl(audioUrl)) {
      setYtUrl(getYouTubeEmbedUrl(audioUrl))
      if (alertData.soundMode === "3s") {
        timerRef.current = setTimeout(() => {
          setYtUrl(null)
          setIsPlaying(false)
        }, 3000)
      }
    } else {
      const audio = new Audio(audioUrl)
      audioRef.current = audio
      audio.loop = alertData.soundMode === "full"
      audio
        .play()
        .then(() => {
          if (alertData.soundMode === "3s") {
            timerRef.current = setTimeout(() => {
              audio.pause()
              setIsPlaying(false)
            }, 3000)
          }
        })
        .catch(() => setIsPlaying(false))
    }
  }

  return (
    <NotificationContext.Provider
      value={{
        activeAlert,
        isPlaying,
        triggerNotification,
        stopAllAudio,
        presets,
        addPreset,
        updatePreset,
        deletePreset,
        alertHistory,
        clearHistory,
      }}
    >
      {children}
      {activeAlert && (
        <div
          className={`fixed top-5 right-5 z-[9999] w-[380px] rounded-xl border shadow-2xl p-4 backdrop-blur-md animate-in slide-in-from-top-3 transition-all ${
            activeAlert.severity === "danger"
              ? "bg-red-50/95 dark:bg-red-950/95 border-red-300 dark:border-red-800 text-red-950 dark:text-red-100"
              : activeAlert.severity === "warning"
              ? "bg-amber-50/95 dark:bg-amber-950/95 border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-100"
              : "bg-blue-50/95 dark:bg-blue-950/95 border-blue-300 dark:border-blue-800 text-blue-950 dark:text-blue-100"
          }`}
        >
          <div className="flex items-start gap-3">
            <div
              className={`p-2 rounded-lg shrink-0 ${
                activeAlert.severity === "danger"
                  ? "bg-red-600 text-white"
                  : activeAlert.severity === "warning"
                  ? "bg-amber-500 text-white"
                  : "bg-blue-600 text-white"
              }`}
            >
              {activeAlert.severity === "danger" ? (
                <ShieldAlert className="h-5 w-5 animate-pulse" />
              ) : activeAlert.severity === "warning" ? (
                <AlertTriangle className="h-5 w-5 animate-bounce" />
              ) : (
                <Info className="h-5 w-5" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-black/10 dark:bg-white/10 uppercase font-semibold">
                  {activeAlert.soundMode === "3s" ? "3 Detik" : "Loop Alarm"}
                </span>
                {!activeAlert.hideStopButton && (
                  <button
                    onClick={() => setActiveAlert(null)}
                    className="opacity-50 hover:opacity-100 p-1"
                    title="Tutup Popup"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <h4 className="text-sm font-bold truncate mt-1">{activeAlert.title}</h4>
              <p className="text-xs mt-1 leading-relaxed opacity-90">{activeAlert.message}</p>
              {activeAlert.targetUsers && activeAlert.targetUsers.length > 0 && (
                <div className="mt-2 text-[10px] p-1.5 rounded bg-black/5 dark:bg-white/5 border border-black/10 dark:border-white/10 font-mono">
                  Target: <strong>{activeAlert.targetUsers.join(", ")}</strong>
                </div>
              )}
              <div className="mt-3 pt-2 border-t border-black/10 dark:border-white/10 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-medium">
                  {isPlaying ? (
                    <>
                      <Volume2 className="h-4 w-4 animate-ping text-red-600 dark:text-red-400 shrink-0" />
                      <span className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                        Alarm Aktif...
                      </span>
                    </>
                  ) : (
                    <span className="text-[11px] opacity-70">Suara Mati</span>
                  )}
                </div>
                {isPlaying && !activeAlert.hideStopButton && (
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={stopAllAudio}
                    className="h-7 text-xs px-2.5 gap-1 shadow-sm font-semibold"
                  >
                    <Square className="h-3 w-3 fill-current" /> Matikan Suara
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {isPlaying && ytUrl && (
        <div className="hidden">
          <iframe src={ytUrl} title="Global Audio Player" allow="autoplay" />
        </div>
      )}
    </NotificationContext.Provider>
  )
}

export const useNotification = () => {
  const context = useContext(NotificationContext)
  if (!context) throw new Error("useNotification must be used within a NotificationProvider")
  return context
}