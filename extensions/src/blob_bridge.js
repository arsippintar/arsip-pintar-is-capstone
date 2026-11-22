/**
 * Jembatan background → halaman web untuk mengambil Blob dari URL blob:.
 *
 * Kenapa perlu: URL blob:https://web.whatsapp.com/<uuid> hanya valid di
 * dalam halaman asalnya. Service worker tidak bisa fetch URL itu, jadi
 * fungsi kecil dijalankan di dalam tab (world MAIN) untuk mengambilnya.
 */

export function isBlobUrl(url) {
  return typeof url === "string" && url.startsWith("blob:")
}

/** blob:https://web.whatsapp.com/xyz → "https://web.whatsapp.com/*" */
export function blobTabPattern(blobUrl) {
  try {
    const origin = new URL(blobUrl.slice("blob:".length)).origin
    return origin && origin !== "null" ? `${origin}/*` : null
  } catch {
    return null
  }
}

/**
 * Cari tab dengan origin yang sama, lalu minta tab itu mengembalikan isi blob.
 * Return Blob, atau null kalau tidak ketemu / sudah tidak valid.
 */
export async function readBlobFromPage(blobUrl, maxBytes = 10 * 1024 * 1024) {
  const pattern = blobTabPattern(blobUrl)

  // Jika origin-nya "null" (blob:null/...), fallback cari di tab aktif terakhir
  const tabs = pattern
    ? await chrome.tabs.query({ url: pattern })
    : await chrome.tabs.query({ active: true, lastFocusedWindow: true })

  for (const tab of tabs) {
    let results
    try {
      results = await chrome.scripting.executeScript({
        target: { tabId: tab.id, allFrames: true },
        world: "MAIN",
        func: readBlobInPage,
        args: [blobUrl, maxBytes],
      })
    } catch (_) {
      continue
    }
    for (const r of results || []) {
      const p = r.result
      if (p && p.base64) {
        const bin = atob(p.base64)
        const bytes = new Uint8Array(bin.length)
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
        return new Blob([bytes], { type: p.type || "" })
      }
    }
  }
  return null
}

/*
 * Fungsi ini DIEKSEKUSI DI DALAM halaman web.
 * Tidak boleh memakai variabel atau import dari file ini.
 */
function readBlobInPage(blobUrl, maxBytes) {
  return (async () => {
    let blob = window.__apBlobStore?.get(blobUrl)?.blob ?? null
    if (!blob) {
      try {
        blob = await (await fetch(blobUrl)).blob()
      } catch (_) {
        return null
      }
    }
    if (blob.size > maxBytes) return null

    const bytes = new Uint8Array(await blob.arrayBuffer())
    let bin = ""
    const CHUNK = 0x8000
    for (let i = 0; i < bytes.length; i += CHUNK) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK))
    }
    return { base64: btoa(bin), type: blob.type }
  })()
}