/**
 * Wrapper chrome.storage.local dengan API promise-based + default values.
 *
 * Kenapa tidak pakai chrome.storage.sync: API key adalah kredensial
 * sensitif. Sync ke Google account = risiko keamanan. Local-only.
 */

import { STORAGE_KEYS, DEFAULT_BACKEND_BASE_URL } from "./config.js"

/**
 * Ambil semua config sekaligus. Return object dengan default value
 * kalau key belum ada. Dipakai background & popup saat boot.
 */
export async function loadConfig() {
  const stored = await chrome.storage.local.get([
    STORAGE_KEYS.apiKey,
    STORAGE_KEYS.backendBaseUrl,
    STORAGE_KEYS.autoArchive,
    STORAGE_KEYS.showNotifications,
    STORAGE_KEYS.recentUploads,
    STORAGE_KEYS.stats,
  ])

  return {
    apiKey: stored[STORAGE_KEYS.apiKey] ?? "",
    backendBaseUrl: stored[STORAGE_KEYS.backendBaseUrl] ?? DEFAULT_BACKEND_BASE_URL,
    autoArchive: stored[STORAGE_KEYS.autoArchive] ?? true,
    showNotifications: stored[STORAGE_KEYS.showNotifications] ?? true,
    recentUploads: stored[STORAGE_KEYS.recentUploads] ?? [],
    stats: stored[STORAGE_KEYS.stats] ?? {
      archivedCount: 0,
      ignoredCount: 0,
      failedCount: 0,
      lastReset: Date.now(),
    },
  }
}

/**
 * Simpan sebagian config (partial update). Hanya field yang dikirim
 * yang akan di-write — sisanya tidak disentuh.
 */
export async function saveConfig(partial) {
  const updates = {}
  if ("apiKey" in partial) updates[STORAGE_KEYS.apiKey] = partial.apiKey
  if ("backendBaseUrl" in partial) updates[STORAGE_KEYS.backendBaseUrl] = partial.backendBaseUrl
  if ("autoArchive" in partial) updates[STORAGE_KEYS.autoArchive] = partial.autoArchive
  if ("showNotifications" in partial) updates[STORAGE_KEYS.showNotifications] = partial.showNotifications
  if ("recentUploads" in partial) updates[STORAGE_KEYS.recentUploads] = partial.recentUploads
  if ("stats" in partial) updates[STORAGE_KEYS.stats] = partial.stats
  await chrome.storage.local.set(updates)
}

export async function clearApiKey() {
  await chrome.storage.local.remove(STORAGE_KEYS.apiKey)
}

/**
 * Tambah satu entry ke recent uploads (untuk UI popup).
 * Auto-trim ke MAX_RECENT_UPLOADS, auto-bump stats counter.
 */
export async function recordUpload(entry, stats) {
  const cfg = await loadConfig()
  const recent = [entry, ...cfg.recentUploads].slice(0, 30)

  const newStats = { ...cfg.stats }
  if (stats === "archived") newStats.archivedCount += 1
  else if (stats === "ignored") newStats.ignoredCount += 1
  else if (stats === "failed") newStats.failedCount += 1

  await saveConfig({ recentUploads: recent, stats: newStats })
}

export async function resetStats() {
  await saveConfig({
    stats: {
      archivedCount: 0,
      ignoredCount: 0,
      failedCount: 0,
      lastReset: Date.now(),
    },
  })
}

/**
 * Listener perubahan storage — dipakai popup untuk auto-refresh
 * ketika background update recent uploads.
 */
export function onConfigChanged(handler) {
  const listener = (changes, areaName) => {
    if (areaName !== "local") return
    handler(changes)
  }
  chrome.storage.onChanged.addListener(listener)
  return () => chrome.storage.onChanged.removeListener(listener)
}
