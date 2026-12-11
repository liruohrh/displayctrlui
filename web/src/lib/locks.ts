import * as React from "react"

/**
 * Features the monitor silently refused to change, learned per colour preset.
 * E.g. an AOC in sRGB ignores brightness writes; once seen, the slider shows a
 * lock until the preset changes.
 */
const locks = new Set<string>()
const listeners = new Set<() => void>()
let version = 0

const key = (bus: number, preset: number, code: number) => `${bus}:${preset}:${code}`

export function markLocked(bus: number, preset: number, code: number) {
  const k = key(bus, preset, code)
  if (locks.has(k)) return
  locks.add(k)
  version++
  listeners.forEach((l) => l())
}

export function unmarkLocked(bus: number, preset: number, code: number) {
  if (locks.delete(key(bus, preset, code))) {
    version++
    listeners.forEach((l) => l())
  }
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useLocked(bus: number, preset: number | undefined, code: number) {
  React.useSyncExternalStore(subscribe, () => version)
  return preset !== undefined && locks.has(key(bus, preset, code))
}
