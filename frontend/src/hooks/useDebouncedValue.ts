import { useEffect, useState } from "react"

/**
 * Return nilai `value` yang di-debounce selama `delayMs` milidetik.
 * Dipakai untuk validasi real-time di form — request tidak terkirim
 * untuk tiap keystroke, melainkan setelah user berhenti mengetik.
 */
export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value)

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs)
    return () => clearTimeout(timer)
  }, [value, delayMs])

  return debounced
}
