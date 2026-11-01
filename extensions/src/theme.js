// src/theme.js

/**
 * Memuat dan mengaplikasikan tema dari chrome.storage.local
 */
export async function initTheme() {
  const data = await chrome.storage.local.get("theme")
  const systemPrefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches
  
  // Jika belum ada preferensi tersimpan, ikuti preferensi OS
  const activeTheme = data.theme || (systemPrefersDark ? "dark" : "light")
  applyTheme(activeTheme)

  // Auto-sync jika tema diubah dari halaman/tab lain
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.theme) {
      applyTheme(changes.theme.newValue)
    }
  })
  
  return activeTheme
}

/**
 * Menyimpan tema baru ke storage
 */
export async function setTheme(newTheme) {
  applyTheme(newTheme)
  await chrome.storage.local.set({ theme: newTheme })
}

/**
 * Toggle antara light dan dark
 */
export async function toggleTheme() {
  const isDark = document.documentElement.classList.contains("dark")
  const newTheme = isDark ? "light" : "dark"
  await setTheme(newTheme)
  return newTheme
}

function applyTheme(theme) {
  if (theme === "dark") {
    document.documentElement.classList.add("dark")
  } else {
    document.documentElement.classList.remove("dark")
  }
}