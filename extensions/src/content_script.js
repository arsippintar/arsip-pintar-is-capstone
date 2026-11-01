/**
 * Content Script — Overlay toast Arsip Pintar
 *
 * Layout identik dengan versi asli (gradient bg, icon bulat, pill badge,
 * confidence badge, garis accent, progress bar).
 * Warna diganti ke Vercel design tokens + stroke & shadow diperkuat.
 *
 * Posisi: kanan bawah layar, toast baru menumpuk ke atas.
 * Aman di-inject berulang kali.
 */

if (!window.__apOverlayInjected) {
  window.__apOverlayInjected = true

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === "AP_SHOW_OVERLAY") {
      showApToast(msg.payload || {})
      sendResponse({ ok: true })
    }
  })
}

const AP_FINAL_TTL_MS      = 5000
const AP_PROCESSING_MAX_MS = 90_000

/* ── Inject style sekali saja ───────────────────────────────────────────── */
function injectApStyles() {
  if (document.getElementById("ap-overlay-styles")) return
  const s = document.createElement("style")
  s.id = "ap-overlay-styles"
  s.textContent = `
    @keyframes ap-slide-in {
      from { opacity: 0; transform: translateX(24px) scale(.96); }
      to   { opacity: 1; transform: translateX(0)    scale(1);   }
    }
    @keyframes ap-slide-out {
      from { opacity: 1; transform: translateX(0)    scale(1);   }
      to   { opacity: 0; transform: translateX(24px) scale(.96); }
    }
    @keyframes ap-spin {
      to { transform: rotate(360deg); }
    }
    @keyframes ap-progress {
      from { width: 0%; }
      to   { width: 100%; }
    }
    .ap-toast-wrap {
      animation: ap-slide-in .28s cubic-bezier(.22,.68,0,1.2) forwards;
    }
    .ap-toast-wrap.ap-leaving {
      animation: ap-slide-out .22s ease-in forwards;
    }
    .ap-icon-spin {
      display: inline-block;
      animation: ap-spin 1s linear infinite;
    }
    .ap-progress-bar {
      position: absolute;
      bottom: 0; left: 0; height: 3px;
      border-radius: 0 0 14px 14px;
      animation: ap-progress var(--ap-ttl, 5s) linear forwards;
    }
  `
  ;(document.head || document.documentElement).appendChild(s)
}

/* ── Container (kanan bawah, tumbuh ke atas) ────────────────────────────── */
function getApContainer() {
  let c = document.getElementById("ap-overlay-container")
  if (c) return c

  injectApStyles()

  c = document.createElement("div")
  c.id = "ap-overlay-container"
  Object.assign(c.style, {
    position:      "fixed",
    bottom:        "28px",
    right:         "24px",
    zIndex:        "2147483647",
    display:       "flex",
    flexDirection: "column-reverse",
    gap:           "10px",
    maxHeight:     "calc(100vh - 56px)",
    overflow:      "hidden",
    pointerEvents: "none",
    fontFamily:    "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  })
  ;(document.body || document.documentElement).appendChild(c)
  return c
}

/* ── Hapus satu toast ───────────────────────────────────────────────────── */
function removeApToast(el) {
  el.classList.add("ap-leaving")
  setTimeout(() => el.remove(), 220)
}

/* ── Deteksi dark mode ───────────────────────────────────────────────────── */
function isDark() {
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches
}

/* ── Palet warna per status — Vercel tokens, light & dark ───────────────── */
function getTheme(status) {
  const dark = isDark()

  const themes = {
    processing: dark ? {
      bg:       "linear-gradient(135deg, #232321 0%, #20201e 100%)",
      border:   "#535353",
      stroke:   "#7b7b7b",
      accent:   "#939392",
      pill:     "rgba(83,83,83,.22)",
      pillText: "#f5f5f4",
      icon:     "↻",
      spin:     true,
      // shadow: dark — lebih tebal karena bg gelap konten halaman bisa terang
      shadow:   "0 0 0 1.5px #535353, 0 0 0 3px rgba(83,83,83,.25), 0 20px 40px -6px rgba(0,0,0,.70), 0 8px 16px -4px rgba(0,0,0,.50)",
    } : {
      bg:       "linear-gradient(135deg, #f4f4f4 0%, #e8e8e8 100%)",
      border:   "#171717",
      stroke:   "#535353",
      accent:   "#6a6a6a",
      pill:     "rgba(23,23,23,.08)",
      pillText: "#171717",
      icon:     "↻",
      spin:     true,
      shadow:   "0 0 0 1.5px #171717, 0 0 0 3px rgba(23,23,23,.12), 0 20px 40px -6px rgba(0,0,0,.18), 0 8px 16px -4px rgba(0,0,0,.10)",
    },

    archived: dark ? {
      bg:       "linear-gradient(135deg, #052e16 0%, #0f2b1e 100%)",
      border:   "#16a34a",
      stroke:   "#4ade80",
      accent:   "#86efac",
      pill:     "rgba(22,163,74,.20)",
      pillText: "#86efac",
      icon:     "✓",
      spin:     false,
      shadow:   "0 0 0 1.5px #16a34a, 0 0 0 3px rgba(22,163,74,.28), 0 20px 40px -6px rgba(0,0,0,.70), 0 8px 16px -4px rgba(0,0,0,.50)",
    } : {
      bg:       "linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)",
      border:   "#16a34a",
      stroke:   "#15803d",
      accent:   "#15803d",
      pill:     "rgba(22,163,74,.12)",
      pillText: "#15803d",
      icon:     "✓",
      spin:     false,
      shadow:   "0 0 0 1.5px #16a34a, 0 0 0 3px rgba(22,163,74,.20), 0 20px 40px -6px rgba(0,0,0,.14), 0 8px 16px -4px rgba(0,0,0,.08)",
    },

    PERLU_TINJAUAN: dark ? {
      bg:       "linear-gradient(135deg, #1c1400 0%, #1c1200 100%)",
      border:   "#d97706",
      stroke:   "#fbbf24",
      accent:   "#fde68a",
      pill:     "rgba(217,119,6,.20)",
      pillText: "#fde68a",
      icon:     "⚠",
      spin:     false,
      shadow:   "0 0 0 1.5px #d97706, 0 0 0 3px rgba(217,119,6,.28), 0 20px 40px -6px rgba(0,0,0,.70), 0 8px 16px -4px rgba(0,0,0,.50)",
    } : {
      bg:       "linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)",
      border:   "#d97706",
      stroke:   "#b45309",
      accent:   "#b45309",
      pill:     "rgba(217,119,6,.12)",
      pillText: "#b45309",
      icon:     "⚠",
      spin:     false,
      shadow:   "0 0 0 1.5px #d97706, 0 0 0 3px rgba(217,119,6,.20), 0 20px 40px -6px rgba(0,0,0,.14), 0 8px 16px -4px rgba(0,0,0,.08)",
    },

    failed: dark ? {
      bg:       "linear-gradient(135deg, #1c0a0a 0%, #1a0f0f 100%)",
      border:   "#dc2626",
      stroke:   "#f87171",
      accent:   "#fca5a5",
      pill:     "rgba(220,38,38,.20)",
      pillText: "#fca5a5",
      icon:     "✕",
      spin:     false,
      shadow:   "0 0 0 1.5px #dc2626, 0 0 0 3px rgba(220,38,38,.28), 0 20px 40px -6px rgba(0,0,0,.70), 0 8px 16px -4px rgba(0,0,0,.50)",
    } : {
      bg:       "linear-gradient(135deg, #fef2f2 0%, #fee2e2 100%)",
      border:   "#dc2626",
      stroke:   "#b91c1c",
      accent:   "#b91c1c",
      pill:     "rgba(220,38,38,.12)",
      pillText: "#b91c1c",
      icon:     "✕",
      spin:     false,
      shadow:   "0 0 0 1.5px #dc2626, 0 0 0 3px rgba(220,38,38,.20), 0 20px 40px -6px rgba(0,0,0,.14), 0 8px 16px -4px rgba(0,0,0,.08)",
    },
  }

  return themes[status] || themes.processing
}

/* ── Warna teks utama (filename) sesuai mode ─────────────────────────────── */
function fgColor() {
  return isDark() ? "#f5f5f4" : "#171717"
}
function mutedColor() {
  return isDark() ? "#939392" : "#6a6a6a"
}

/* ── Render satu toast ──────────────────────────────────────────────────── */
function showApToast({ id, filename, status, label, confidence, message }) {
  const container = getApContainer()
  const toastId   = `ap-toast-${id}`
  let   toastEl   = document.getElementById(toastId)

  // ignored / dismiss → tutup toast "processing" diam-diam
  if (status === "ignored" || status === "dismiss") {
    if (toastEl) removeApToast(toastEl)
    return
  }

  const theme = getTheme(status)

  /* Buat elemen baru jika belum ada */
  if (!toastEl) {
    toastEl = document.createElement("div")
    toastEl.id        = toastId
    toastEl.className = "ap-toast-wrap"
    Object.assign(toastEl.style, {
      position:     "relative",
      width:        "340px",
      boxSizing:    "border-box",
      padding:      "14px 16px 16px",
      borderRadius: "14px",
      background:   theme.bg,
      border:       `1.5px solid ${theme.border}`,
      boxShadow:    theme.shadow,
      overflow:     "hidden",
      pointerEvents:"auto",
      cursor:       "default",
    })
    container.appendChild(toastEl)
  } else {
    // Update: terapkan ulang theme baru (mis. processing → archived)
    toastEl.style.background = theme.bg
    toastEl.style.border     = `1.5px solid ${theme.border}`
    toastEl.style.boxShadow  = theme.shadow
  }

  /* Isi konten (ditulis ulang setiap update) */
  toastEl.textContent = ""

  /* — Baris atas: icon + label status — */
  const row1 = document.createElement("div")
  Object.assign(row1.style, {
    display:      "flex",
    alignItems:   "center",
    gap:          "8px",
    marginBottom: "7px",
  })

  // Icon bulat kecil
  const iconWrap = document.createElement("div")
  Object.assign(iconWrap.style, {
    width:          "26px",
    height:         "26px",
    borderRadius:   "50%",
    background:     theme.pill,
    border:         `1.5px solid ${theme.stroke}`,
    boxShadow:      `0 0 0 2px ${theme.border}22`,
    display:        "flex",
    alignItems:     "center",
    justifyContent: "center",
    fontSize:       "13px",
    flexShrink:     "0",
    color:          theme.pillText,
  })
  const iconEl = document.createElement("span")
  if (theme.spin) iconEl.className = "ap-icon-spin"
  iconEl.textContent = theme.icon
  iconWrap.appendChild(iconEl)

  // Status pill (label kecil)
  let badgeText = ""
  if (status === "processing")         badgeText = "Memproses…"
  else if (status === "archived")      badgeText = label ? `${label}` : "Tersimpan"
  else if (status === "PERLU_TINJAUAN") badgeText = label ? `${label}` : "Perlu Tinjauan"
  else if (status === "failed")        badgeText = "Gagal"

  const pill = document.createElement("div")
  Object.assign(pill.style, {
    display:       "inline-flex",
    alignItems:    "center",
    gap:           "4px",
    padding:       "2px 9px",
    borderRadius:  "999px",
    background:    theme.pill,
    border:        `1.5px solid ${theme.stroke}`,
    fontSize:      "11px",
    fontWeight:    "600",
    color:         theme.pillText,
    letterSpacing: "0.03em",
    textTransform: "uppercase",
  })
  pill.textContent = badgeText

  // Confidence badge (jika ada)
  if (status === "archived" && confidence) {
    const conf = document.createElement("span")
    Object.assign(conf.style, {
      marginLeft:   "auto",
      fontSize:     "11px",
      fontWeight:   "700",
      color:        theme.accent,
      background:   theme.pill,
      padding:      "1px 7px",
      borderRadius: "999px",
      border:       `1.5px solid ${theme.stroke}`,
    })
    conf.textContent = `${Math.round(confidence * 100)}%`
    row1.appendChild(iconWrap)
    row1.appendChild(pill)
    row1.appendChild(conf)
  } else {
    row1.appendChild(iconWrap)
    row1.appendChild(pill)
  }

  /* — Nama file — */
  const fname = document.createElement("div")
  Object.assign(fname.style, {
    fontSize:     "13px",
    fontWeight:   "500",
    color:        fgColor(),
    overflow:     "hidden",
    textOverflow: "ellipsis",
    whiteSpace:   "nowrap",
    marginBottom: message ? "4px" : "0",
  })
  fname.textContent = filename || "Mengunduh file..."

  /* — Pesan tambahan (opsional) — */
  toastEl.appendChild(row1)
  toastEl.appendChild(fname)

  if (message) {
    const msg = document.createElement("div")
    Object.assign(msg.style, {
      fontSize:     "11px",
      color:        mutedColor(),
      marginTop:    "3px",
      overflow:     "hidden",
      textOverflow: "ellipsis",
      whiteSpace:   "nowrap",
    })
    msg.textContent = message
    toastEl.appendChild(msg)
  }

  /* — Garis bawah accent — */
  const accentLine = document.createElement("div")
  Object.assign(accentLine.style, {
    position:     "absolute",
    bottom:       "0",
    left:         "0",
    width:        "100%",
    height:       "2px",
    background:   `linear-gradient(90deg, ${theme.border}, ${theme.accent})`,
    borderRadius: "0 0 14px 14px",
    opacity:      "0.85",
  })
  toastEl.appendChild(accentLine)

  /* — Progress bar (hanya untuk status final) — */
  if (status !== "processing") {
    const bar = document.createElement("div")
    bar.className = "ap-progress-bar"
    Object.assign(bar.style, {
      background:  `linear-gradient(90deg, ${theme.border}, ${theme.accent})`,
      "--ap-ttl":  `${AP_FINAL_TTL_MS / 1000}s`,
      opacity:     "0.6",
    })
    toastEl.appendChild(bar)
  }

  /* — Timer hapus — */
  clearTimeout(toastEl._apTimer)
  const ttl = status === "processing" ? AP_PROCESSING_MAX_MS : AP_FINAL_TTL_MS
  toastEl._apTimer = setTimeout(() => removeApToast(toastEl), ttl)
}