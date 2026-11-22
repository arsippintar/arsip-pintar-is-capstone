/**
 * Background Service Worker — pusat kendali extension.
 *
 * Sesuai PRD Modul 2 (F-UPL-02): tangkap event download di browser,
 * POST file ke /api/dokumen/extension-upload, jalankan RAM-First engine
 * di server. Kalau AI reject, server return accepted=false dan kita
 * diam (silent ignore — PRD).
 *
 * Strategi event source:
 *   - chrome.downloads.onCreated  → file baru mulai di-download
 *   - chrome.downloads.onChanged  → state.COMPLETE saat file selesai
 *                                  (kita butuh blob final untuk upload)
 *
 * Alasan tidak upload dari onCreated: saat event ini fire, file belum
 * selesai ditulis ke disk. Kita tunggu COMPLETE, baru fetch blob dari
 * fileURL (yang masih valid selama session browser aktif).
 *
 * Import via dynamic import karena service worker Manifest V3 mendukung
 * ES modules lewat "type": "module" di manifest.
 */

import {
  MAX_FILE_SIZE_BYTES,
  shouldSkipUrl,
  isAllowedFile,
} from "./src/config.js"
import { loadConfig, recordUpload, resetStats, saveConfig } from "./src/storage.js"
import { uploadExtensionFile, testConnection } from "./src/api.js"
import { isBlobUrl, readBlobFromPage } from "./src/blob_bridge.js"

// ─── Boot ────────────────────────────────────────────────────────────────
chrome.runtime.onInstalled.addListener(() => {
  console.log("[arsip-pintar] installed")
  // Alarm harian untuk housekeeping stats (reset tidak wajib, tapi
  // berguna kalau kita mau kasih ringkasan harian).
  chrome.alarms.create("ap-housekeeping", { periodInMinutes: 60 * 24 })
})

chrome.runtime.onStartup.addListener(() => {
  console.log("[arsip-pintar] started")
})

// ─── Download interceptor ───────────────────────────────────────────────
// Map downloadId → {url, filename} supaya onChanged tahu file mana
// yang selesai. onChanged tidak bawa URL — cuma id + state.
const pendingDownloads = new Map()

chrome.downloads.onCreated.addListener((item) => {
  // Snapshot saat download baru dimulai.
  // item.filename di onCreated adalah path absolut di disk (mis.
  // "C:\Users\budi\Downloads\KRS.pdf"). Ambil basename-nya saja supaya
  // filter ekstensi di needsBetterFilename & isAllowedFile bekerja benar.
  const rawFilename = item.filename || ""
  const basename = rawFilename.split(/[\\/]/).pop() || rawFilename

  pendingDownloads.set(String(item.id), {
    id: item.id,
    url: item.finalUrl || item.url,
    referrer: item.referrer || "",
    filename: basename,
    mimeType: item.mime,
    bytesTotal: item.fileSize ?? item.totalBytes ?? 0,
    startTs: Date.now(),
  })
})

chrome.downloads.onChanged.addListener(async (delta) => {
  if (!delta.state || delta.state.current !== "complete") return
  const id = String(delta.id)
  let meta = pendingDownloads.get(id)
  pendingDownloads.delete(id)

  // <-- TAMBAHKAN FALLBACK INI (jika Service Worker sempat restart saat download)
  if (!meta) {
    const [item] = await chrome.downloads.search({ id: delta.id })
    if (!item) return
    const rawFilename = item.filename || ""
    meta = {
      id: item.id,
      url: item.finalUrl || item.url,
      referrer: item.referrer || "",
      filename: rawFilename.split(/[\\/]/).pop() || rawFilename,
      mimeType: item.mime,
      bytesTotal: item.fileSize ?? item.totalBytes ?? 0,
      startTs: Date.now(),
    }
  }

  // Off-load ke worker agar listener tidak blocking.
  handleCompletedDownload(meta).catch((err) => {
    console.error("[arsip-pintar] handleCompletedDownload error:", err)
  })
})

// ─── Overlay tab tracker ────────────────────────────────────────────────
// taskId -> Set(tabId): mencatat tab mana yang sudah menampilkan toast
// "processing" untuk satu task, supaya update final (sukses/gagal/ignored)
// tetap sampai ke tab yang sama walaupun user sudah pindah tab saat OCR.
const overlayTabs = new Map()

async function sendOverlay(tabId, payload) {
  const msg = { type: "AP_SHOW_OVERLAY", payload }
  try {
    await chrome.tabs.sendMessage(tabId, msg)
    return true
  } catch (_) {
    // Tab dibuka SEBELUM extension di-load/reload → content script belum ada.
    // Inject manual, lalu kirim ulang.
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ["src/content_script.js"],
      })
      await chrome.tabs.sendMessage(tabId, msg)
      return true
    } catch (err) {
      // chrome://, Chrome Web Store, PDF viewer bawaan, dsb. memang tidak bisa.
      console.log("[EXT] overlay tidak bisa ditampilkan di tab", tabId, err.message)
      return false
    }
  }
}

async function notifyTabOverlay(payload) {
  try {
    const targets = new Set(overlayTabs.get(payload.id) || [])

    // lastFocusedWindow, BUKAN currentWindow: di service worker
    // "currentWindow" tidak jelas dan sering mengembalikan array kosong.
    const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
    if (active?.id) targets.add(active.id)

    for (const tabId of targets) {
      const ok = await sendOverlay(tabId, payload)
      if (ok) {
        if (!overlayTabs.has(payload.id)) overlayTabs.set(payload.id, new Set())
        overlayTabs.get(payload.id).add(tabId)
      }
    }

    // Status final → bersihkan tracking agar Map tidak bocor memori.
    if (payload.status !== "processing") overlayTabs.delete(payload.id)
  } catch (err) {
    console.warn("[EXT] Gagal mengirim overlay ke tab:", err)
  }
}

// ─── Blob fallback ──────────────────────────────────────────────────────
/**
 * Helper fallback untuk mengambil Blob dari Chrome Download item
 * ketika fetch langsung ke URL gagal (mis. redirect sudah expired).
 */
async function getBlobFromDownloadId(downloadId) {
  return new Promise((resolve, reject) => {
    chrome.downloads.search({ id: Number(downloadId) }, async (items) => {
      if (!items || items.length === 0) {
        return reject(new Error("Download item tidak ditemukan"))
      }
      const item = items[0]
      try {
        const targetUrl = item.finalUrl || item.url
        const res = await fetch(targetUrl)
        const b = await res.blob()
        resolve(b)
      } catch (e) {
        reject(e)
      }
    })
  })
}

// ─── Pipeline utama ─────────────────────────────────────────────────────
/**
 * Pipeline utama: filter → fetch → upload → catat.
 * Filter dilakukan sebelum fetch supaya tidak buang bandwidth untuk
 * file yang pasti ditolak.
 *
 * Logging: setiap stage dicatat ke console dengan prefix ``[EXT]``
 * supaya gampang di-grep. Backend punya logging seragam — lihat
 * ``backend/app/modules/dokumen/router.py::upload_extension``.
 */
async function handleCompletedDownload(meta) {
  const t0 = Date.now()
  const cfg = await loadConfig()
  if (!cfg.autoArchive) {
    console.log("[EXT] skip: autoArchive off", meta.filename)
    return
  }
  if (!cfg.apiKey) {
    console.warn("[EXT] skip: no apiKey configured")
    return
  }

  // ── Filter ─────────────────────────────────────────────────────────
  if (shouldSkipUrl(meta.url, cfg.backendBaseUrl, meta.referrer)) {
    console.log("[EXT] skip: internal/self or null-origin blob url", meta.url, meta.referrer)
    return
  }

  if (meta.bytesTotal > MAX_FILE_SIZE_BYTES) {
    console.log(
      "[EXT] skip: oversize pre-fetch bytes=%d max=%d",
      meta.bytesTotal, MAX_FILE_SIZE_BYTES,
    )
    await recordUpload(
      {
        filename: meta.filename,
        url: meta.url,
        status: "ignored",
        reason: `> ${MAX_FILE_SIZE_BYTES / 1024 / 1024} MB`,
        ts: Date.now(),
      },
      "ignored",
    )
    return
  }

  // MIME pre-filter: tolak yang jelas-jelas bukan dokumen TANPA fetch
  // (hemat bandwidth). MIME octet-stream atau kosong diteruskan — nama
  // file asli baru ketauan setelah fetch Content-Disposition.
  const mimePre = preFilterMime(meta.mimeType)
  if (mimePre === "reject") {
    console.log(
      "[EXT] skip: non-document mime mime=%s filename=%s url=%s",
      meta.mimeType, meta.filename, meta.url,
    )
    return
  }

  // ── Fetch → Blob ───────────────────────────────────────────────────
  // ── Fetch → Blob ───────────────────────────────────────────────────
  let blob
  const tFetchStart = Date.now()
  try {
    if (isBlobUrl(meta.url)) {
      // <-- LANGSUNG AMBIL DARI TAB (tanpa fetch() yang pasti gagal di Service Worker)
      blob = await readBlobFromPage(meta.url, MAX_FILE_SIZE_BYTES)
      if (!blob) throw new Error("Blob tidak ditemukan di tab (sudah di-revoke?)")
    } else {
      const res = await fetch(meta.url, { credentials: "include" })
      if (!res.ok) {
        throw new Error(`Fetch HTTP ${res.status}`)
      }

      const ct = res.headers.get("content-type")
      if (ct) {
        const ctClean = ct.split(";")[0].trim().toLowerCase()
        if (ctClean && ctClean !== meta.mimeType) {
          console.log("[EXT] mime override: %s → %s", meta.mimeType, ctClean)
          meta.mimeType = ctClean
        }
      }

      if (needsBetterFilename(meta.filename, meta.mimeType)) {
        const cdName = parseFilenameFromContentDisposition(
          res.headers.get("content-disposition"),
        )
        if (cdName) {
          console.log("[EXT] filename override (CD): %s → %s", meta.filename, cdName)
          meta.filename = cdName
        } else {
          try {
            const urlPath = new URL(meta.url).pathname
            const urlBase = urlPath.split("/").pop()
            const urlDecoded = decodeURIComponent(urlBase || "")
            if (urlDecoded && /\.(pdf|png|jpe?g|gif|webp|bmp|tiff)$/i.test(urlDecoded)) {
              console.log("[EXT] filename override (URL): %s → %s", meta.filename, urlDecoded)
              meta.filename = urlDecoded
            }
          } catch (_) { /* URL tidak valid, abaikan */ }
        }
      }

      blob = await res.blob()
    }
  } catch (err) {
    console.warn(
      "[EXT] fetch failed in %ss url=%s err=%s",
      ((Date.now() - tFetchStart) / 1000).toFixed(2),
      meta.url,
      err.message,
    )
    try {
      blob = isBlobUrl(meta.url)
        ? await readBlobFromPage(meta.url, MAX_FILE_SIZE_BYTES)
        : await getBlobFromDownloadId(meta.id)
      if (!blob) throw new Error("blob tidak ditemukan di tab (sudah di-revoke?)")
    } catch (fallbackErr) {
      console.error("[EXT] Fetch & Fallback keduanya gagal:", fallbackErr.message)
      await recordUpload(
        {
          filename: meta.filename,
          url: meta.url,
          status: "failed",
          reason: `Gagal mengunduh file dari browser: ${err.message}`,
          ts: Date.now(),
        },
        "failed",
      )
      if (cfg.showNotifications) {
        notify(`Gagal mengambil file`, `${meta.filename} — ${err.message}`, "err")
      }
      return
    }
  }

  console.log(
    "[EXT] fetch ok in %ss  size=%d bytes  mime=%s",
    ((Date.now() - tFetchStart) / 1000).toFixed(2),
    blob.size,
    blob.type,
  )

  // Final whitelist check setelah filename + Content-Type akurat.
  if (!isAllowedFile({ mimeType: meta.mimeType, filename: meta.filename, url: meta.url })) {
    console.log(
      "[EXT] skip: post-fetch non-document mime=%s filename=%s",
      meta.mimeType, meta.filename,
    )
    return
  }

  // Re-cek ukuran aktual blob (fileSize dari onCreated bisa tidak akurat
  // untuk streamed responses).
  if (blob.size > MAX_FILE_SIZE_BYTES) {
    console.log(
      "[EXT] skip: post-fetch oversize size=%d max=%d",
      blob.size, MAX_FILE_SIZE_BYTES,
    )
    await recordUpload(
      {
        filename: meta.filename,
        url: meta.url,
        status: "ignored",
        reason: `> ${MAX_FILE_SIZE_BYTES / 1024 / 1024} MB (after fetch)`,
        ts: Date.now(),
      },
      "ignored",
    )
    return
  }

  // ── Upload ─────────────────────────────────────────────────────────
  // Retry policy: 1x retry dengan delay 2s untuk NETWORK/timeout errors.
  // Tidak retry untuk ``accepted=false`` dari server (engine reject = final).
  // Backend sekarang sudah ada watchdog 25s di process_upload, jadi
  // kalau pun request di-cancel, server balas dengan accepted=false
  // reason=ocr_timeout — bukan network error.
  console.log(
    "[EXT] upload start  filename=%s  size=%d  mime=%s",
    meta.filename, blob.size, blob.type || meta.mimeType,
  )
  const tUploadStart = Date.now()
  const taskId = String(Date.now()) // Unique ID untuk toast di tab

  // Tampilkan toast "Memproses..." ke tab aktif.
  if (cfg.showNotifications) {
    notifyTabOverlay({
      id: taskId,
      filename: meta.filename,
      status: "processing",
      message: "Mengunggah file & menjalankan OCR AI...",
    })
  }

  let result = null
  // Upload + retry 1× untuk network/timeout errors.
  // Backend sudah watchdog 25s di process_upload, jadi kalau pun
  // engine ke-cancel, server balas dengan accepted=false
  // reason=ocr_timeout — bukan network error. Catch di sini
  // hanya untuk network failures (524/fetch abort/timeout).
  try {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        result = await uploadExtensionFile({
          baseUrl: cfg.backendBaseUrl,
          apiKey: cfg.apiKey,
          blob,
          filename: meta.filename,
          mimeType: blob.type || meta.mimeType,
        })
        if (attempt === 2) {
          console.log("[EXT] upload retry sukses (attempt 2)")
        }
        break
      } catch (err) {
        const isRetryable = err.message?.match(
          /Failed to fetch|NetworkError|timeout|524|ETIMEDOUT|aborted/i
        )
        if (attempt === 1 && isRetryable) {
          console.warn(
            "[EXT] upload attempt 1 gagal (%s) — retry dalam 2s…",
            err.message,
          )
          await new Promise((r) => setTimeout(r, 2000))
          continue
        }
        // Either attempt 2 failed, or non-retryable error → propagate
        throw err
      }
    }
  } catch (err) {
    const uploadMs = Date.now() - tUploadStart
    console.error(
      "[EXT] upload failed (after retries) in %ss  err=%s",
      (uploadMs / 1000).toFixed(2),
      err.message,
    )
    await recordUpload(
      {
        filename: meta.filename,
        url: meta.url,
        status: "failed",
        reason: err.message,
        ts: Date.now(),
      },
      "failed",
    )
    if (cfg.showNotifications) {
      const looksLike524 = err.message?.match(/524|HTTP\/2|fail/i)
      const body = looksLike524
        ? `${meta.filename} — server timeout (524). Periksa daftar dokumen: file mungkin tetap tersimpan.`
        : `${meta.filename} — ${err.message}`
      notify(
        looksLike524 ? "Upload timeout (cek list dokumen)" : "Upload gagal",
        body,
        "err",
      )
      notifyTabOverlay({
        id: taskId,
        filename: meta.filename,
        status: "failed",
        message: err.message,
      })
    }
    console.log(
      "[EXT] pipeline end  total=%ss  filename=%s",
      ((Date.now() - t0) / 1000).toFixed(2),
      meta.filename,
    )
    return
  }

  const uploadMs = Date.now() - tUploadStart

  // ── Hasil upload ───────────────────────────────────────────────────
  if (result.accepted) {
    const doc = result.dokumen
    // Perbaikan: gunakan label_prediksi_nama sesuai schema DokumenOut backend
    const finalLabel = doc?.label_nama || doc?.label_prediksi_nama || "Tersimpan"
    const confPct = doc?.ocr_akurasi != null
      ? `${Math.round(doc.ocr_akurasi * 100)}%`
      : null
    console.log(
      "[EXT] upload ok in %ss  status=%s  label=%s  conf=%s  doc_id=%s",
      (uploadMs / 1000).toFixed(2),
      doc?.status || "?",
      finalLabel,
      confPct || "?",
      doc?.id,
    )
    await recordUpload(
      {
        filename: doc?.nama_file_asli || meta.filename,
        url: meta.url,
        status: "archived",
        reason: null,
        label: finalLabel,
        confidence: doc?.ocr_akurasi,
        documentId: doc?.id,
        statusFinal: doc?.status,
        ts: Date.now(),
      },
      "archived",
    )
    if (cfg.showNotifications) {
      const title = doc?.status === "PERLU_TINJAUAN"
        ? `Perlu tinjauan · ${finalLabel}`
        : `✓ Tersimpan · ${finalLabel}`
      const body = confPct
        ? `${meta.filename} (keyakinan ${confPct})`
        : meta.filename
      notify(title, body, "ok")
      notifyTabOverlay({
        id: taskId,
        filename: doc?.nama_file_asli || meta.filename,
        status: doc?.status === "PERLU_TINJAUAN" ? "PERLU_TINJAUAN" : "archived",
        label: finalLabel,
        confidence: doc?.ocr_akurasi,
      })
    }
  } else {
    // Pisahkan antara penolakan aturan/AI (ignored) dan kendala teknis (failed)
    const reasonText = result.reason || "Dokumen tidak termasuk kategori akademik."
    const isTechnicalFailure = /waktu pemrosesan|penyimpanan server|mengompresi/i.test(reasonText)
    const entryStatus = isTechnicalFailure ? "failed" : "ignored"

    console.log(
      "[EXT] upload %s in %ss  reason=%s",
      entryStatus,
      (uploadMs / 1000).toFixed(2),
      reasonText,
    )
    await recordUpload(
      {
        filename: meta.filename,
        url: meta.url,
        status: entryStatus,
        reason: reasonText,
        ts: Date.now(),
      },
      entryStatus,
    )

    if (cfg.showNotifications) {
      if (isTechnicalFailure) {
        notify("Arsip Gagal", `${meta.filename} — ${reasonText}`, "err")
        notifyTabOverlay({
          id: taskId,
          filename: meta.filename,
          status: "failed",
          message: reasonText,
        })
      } else {
        // Tutup toast "Memproses" diam-diam untuk dokumen yang diabaikan
        notifyTabOverlay({ id: taskId, status: "ignored" })
      }
    }
  }

  console.log(
    "[EXT] pipeline end  total=%ss  filename=%s",
    ((Date.now() - t0) / 1000).toFixed(2),
    meta.filename,
  )
}

// ─── Notifikasi OS ──────────────────────────────────────────────────────
/**
 * Buat notifikasi Chrome. ``kind`` menentukan icon:
 *   - "ok"  → sukses upload
 *   - "err" → gagal
 *   - "warn"→ perlu tinjauan
 *
 * Karena notifikasi OS butuh permission dan sering dinonaktifkan user,
 * untuk case paling penting (sukses upload) kita juga render banner
 * in-popup — lihat ``popup.js::render()``.
 */
function notify(title, body, kind = "ok") {
  const iconMap = {
    ok: "icons/icon-128.png",
    err: "icons/icon-128.png",
    warn: "icons/icon-128.png",
  }
  try {
    chrome.notifications.create(
      {
        type: "basic",
        iconUrl: iconMap[kind] || iconMap.ok,
        title,
        message: body || "",
        silent: kind === "ok", // silent untuk sukses supaya tidak berisik saat batch
      },
      (notifId) => {
        // Auto-clear setelah 5 detik supaya tidak numpuk di notification center.
        if (chrome.runtime.lastError) return
        setTimeout(() => chrome.notifications.clear(notifId, () => {}), 5000)
      },
    )
  } catch (err) {
    console.warn("[EXT] notification failed:", err)
  }
}

// ─── Helpers ────────────────────────────────────────────────────────────
/**
 * Kembalikan true kalau filename dari Chrome `downloads.onCreated` perlu
 * diganti dari response headers. Dipakai untuk URL seperti Google Drive
 * yang kasih nama generic (atau kosong) di path / suggestedFilename.
 */
function needsBetterFilename(filename, mimeType) {
  if (!filename) return true
  const base = filename.toLowerCase().split(/[\\/]/).pop() // basename only
  if (!base) return true
  // Nama generic Chrome (download, unnamed, download.pdf asal-asalan).
  if (/^(download|unnamed|file|untitled)(\.[a-z0-9]+)?$/i.test(base)) return true
  // Tidak punya ekstensi file yang umum.
  if (!/\.(pdf|png|jpe?g|gif|webp|bmp|tiff)$/i.test(base)) return true
  return false
}

/**
 * MIME pre-filter sebelum fetch — hemat bandwidth dengan menolak tipe
 * yang jelas-jelas non-dokumen (video/audio/zip/installer).
 *
 * Return:
 *   "allow" — MIME eksplisit di whitelist, lanjut fetch
 *   "maybe" — MIME kosong/octet-stream, lanjut fetch (butuh Content-Disposition)
 *   "reject"— MIME eksplisit non-dokumen, skip tanpa fetch
 */
function preFilterMime(mimeType) {
  const m = (mimeType || "").toLowerCase().trim()
  if (!m) return "maybe"
  if (m === "application/octet-stream" || m === "binary/octet-stream") return "maybe"
  if (m.startsWith("application/pdf") || m.startsWith("image/")) return "allow"
  return "reject"
}

/**
 * Parse filename dari Content-Disposition header.
 * Support format RFC 6266:
 *   attachment; filename="KRS Genap 2024.pdf"
 *   attachment; filename=KRS.pdf
 *   attachment; filename*=UTF-8''KRS%20Genap%202024.pdf
 * Return string nama file, atau null kalau tidak ada.
 */
function parseFilenameFromContentDisposition(header) {
  if (!header) return null

  // filename*= (RFC 5987 encoded) — prioritas tertinggi.
  const star = header.match(/filename\*\s*=\s*([^;]+)/i)
  if (star) {
    const raw = star[1].trim().replace(/^["']|["']$/g, "")
    // Format: charset'lang'value (mis. UTF-8''KRS%20Genap.pdf)
    const parts = raw.split("'")
    const encoded = parts.length === 3 ? parts[2] : raw
    try {
      return decodeURIComponent(encoded)
    } catch {
      return encoded
    }
  }

  // filename= biasa.
  const plain = header.match(/filename\s*=\s*([^;]+)/i)
  if (plain) {
    return plain[1].trim().replace(/^["']|["']$/g, "")
  }

  return null
}

// ─── Message router (popup → background) ────────────────────────────────
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== "object") return

  if (msg.type === "AP_TEST_CONNECTION") {
    ;(async () => {
      const cfg = await loadConfig()
      try {
        const me = await testConnection({ baseUrl: cfg.backendBaseUrl, apiKey: cfg.apiKey })
        sendResponse({ ok: true, user: me })
      } catch (err) {
        sendResponse({ ok: false, error: err.message })
      }
    })()
    return true // async response
  }

  if (msg.type === "AP_GET_STATUS") {
    ;(async () => {
      const cfg = await loadConfig()
      sendResponse({ ok: true, config: cfg })
    })()
    return true
  }

  if (msg.type === "AP_CLEAR_HISTORY") {
    ;(async () => {
      await resetStats()
      await saveConfig({ recentUploads: [] })
      sendResponse({ ok: true })
    })()
    return true
  }
})

// ─── Alarm housekeeping ────────────────────────────────────────────────
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "ap-housekeeping") {
    // Placeholder: kalau nanti mau prune recent uploads > 7 hari,
    // lakukan di sini. Saat ini no-op.
    console.log("[arsip-pintar] housekeeping tick")
  }
})