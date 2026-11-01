/**
 * MAIN world content script — jalan di konteks halaman web (bukan sandbox
 * extension), supaya bisa membungkus URL.createObjectURL milik halaman.
 *
 * Tujuan: WhatsApp Web / Telegram Web / dll. membuat file download dengan
 * URL.createObjectURL(blob) lalu langsung menghapusnya (revokeObjectURL).
 * Dengan menyimpan referensi Blob di sini, extension masih bisa mengambil
 * isinya setelah download selesai.
 */
(() => {
  if (window.__apBlobHookInstalled) return
  window.__apBlobHookInstalled = true

  const MAX_ENTRIES = 20
  const TTL_MS = 10 * 60 * 1000
  const store = new Map() // blobUrl -> { blob, ts }
  window.__apBlobStore = store

  const origCreate = URL.createObjectURL.bind(URL)
  URL.createObjectURL = function (obj) {
    const url = origCreate(obj)
    try {
      if (obj instanceof Blob) {
        store.set(url, { blob: obj, ts: Date.now() })
        const now = Date.now()
        for (const [k, v] of store) {
          if (now - v.ts > TTL_MS) store.delete(k)
        }
        while (store.size > MAX_ENTRIES) {
          store.delete(store.keys().next().value)
        }
      }
    } catch (_) { /* jangan ganggu halaman */ }
    return url
  }
})()