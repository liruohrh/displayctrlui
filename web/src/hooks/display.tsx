import * as React from "react"
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import {
  ApiError,
  api,
  hex,
  queueWrite,
  type Capabilities,
  type Display,
  type DisplayState,
} from "@/lib/api"
import { markLocked, unmarkLocked, useLocked } from "@/lib/locks"
import { featureLabel, presetInfo, USER_PRESET, VCP } from "@/lib/vcp"

export function toastError(err: unknown, title?: string) {
  const e = err instanceof ApiError ? err : new ApiError(String(err), 0)
  toast.error(title ?? e.message, { description: title ? e.message : e.hint })
}

/** Number of writes in flight across the app; polling pauses while > 0. */
let activeWrites = 0

export const keys = {
  info: ["info"] as const,
  displays: ["displays"] as const,
  caps: (bus: number) => ["caps", bus] as const,
  state: (bus: number) => ["state", bus] as const,
  presets: ["presets"] as const,
}

interface DisplayCtx {
  bus: number
  display: Display
  caps: Capabilities | undefined
  capsLoading: boolean
  state: DisplayState | undefined
  stateLoading: boolean
  stateError: unknown
  refetchState: () => void
  stateFetching: boolean
  has: (code: number) => boolean
}

const Ctx = React.createContext<DisplayCtx | null>(null)

export function DisplayProvider({ display, children }: { display: Display; children: React.ReactNode }) {
  const bus = display.bus
  const caps = useQuery({
    queryKey: keys.caps(bus),
    queryFn: () => api.capabilities(bus),
    staleTime: Infinity,
    retry: 1,
  })
  const state = useQuery({
    queryKey: keys.state(bus),
    queryFn: () => api.state(bus),
    enabled: caps.isSuccess,
    staleTime: 5_000,
    refetchInterval: () => (activeWrites > 0 ? false : 20_000),
    retry: 1,
  })
  const has = React.useCallback(
    (code: number) => !!caps.data?.features.some((f) => f.code === code),
    [caps.data]
  )
  const value: DisplayCtx = {
    bus,
    display,
    caps: caps.data,
    capsLoading: caps.isPending,
    state: state.data,
    stateLoading: state.isPending,
    stateError: caps.error ?? state.error,
    refetchState: () => void state.refetch(),
    stateFetching: state.isFetching,
    has,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useDisplay() {
  const c = React.useContext(Ctx)
  if (!c) throw new Error("useDisplay must be used inside DisplayProvider")
  return c
}

function patchState(old: DisplayState | undefined, code: number, value: number): DisplayState | undefined {
  if (!old) return old
  const k = hex(code)
  const prev = old.values[k] ?? { code, type: "SNC" as const, current: value, max: 0 }
  const bytes = prev.bytes ? [prev.bytes[0], prev.bytes[1], (value >> 8) & 0xff, value & 0xff] : undefined
  return { ...old, values: { ...old.values, [k]: { ...prev, current: value, bytes, error: undefined } } }
}

/**
 * Live control for one VCP feature. Changes are shown immediately, streamed
 * to the monitor through a per-feature queue, and written into the cache.
 */
export function useVcpControl(code: number) {
  const { bus, state, has } = useDisplay()
  const qc = useQueryClient()
  const server = state?.values[hex(code)]
  const locked = useLocked(bus, state?.values[hex(VCP.colorPreset)]?.current, code)
  const [local, setLocal] = React.useState<number | null>(null)
  const [busy, setBusy] = React.useState(false)
  const busyRef = React.useRef(false)

  const set = React.useCallback(
    (v: number) => {
      setLocal(v)
      if (!busyRef.current) {
        busyRef.current = true
        activeWrites++
        setBusy(true)
      }
      void qc.cancelQueries({ queryKey: keys.state(bus) })
      // These hooks belong to the first write of a burst (see queueWrite).
      let failed = false
      let last: number | undefined
      queueWrite(bus, code, v, {
        onDone: (val) => {
          last = val
          qc.setQueryData<DisplayState>(keys.state(bus), (old) => patchState(old, code, val))
        },
        onError: (err) => {
          failed = true
          toastError(err, `设置「${featureLabel[code] ?? hex(code)}」失败`)
        },
        onIdle: () => {
          activeWrites = Math.max(0, activeWrites - 1)
          busyRef.current = false
          setBusy(false)
          setLocal(null)
          if (failed) {
            void qc.invalidateQueries({ queryKey: keys.state(bus) })
          } else if (code === VCP.colorPreset) {
            // Switching preset can change other values on the monitor side.
            setTimeout(() => void qc.invalidateQueries({ queryKey: keys.state(bus) }), 300)
          } else if (last !== undefined && VERIFY.has(code)) {
            void verifyWrite(qc, bus, code, last)
          }
        },
      })
    },
    [bus, code, qc]
  )

  return {
    supported: has(code),
    readable: !!server && server.type !== "ERR",
    value: local ?? server?.current,
    max: server?.max || 100,
    raw: server,
    busy,
    locked,
    set,
  }
}

/** Features whose write is read back, because monitors may silently ignore it. */
const VERIFY = new Set<number>([
  VCP.brightness, VCP.contrast, VCP.volume,
  VCP.gainR, VCP.gainG, VCP.gainB,
  VCP.blackR, VCP.blackG, VCP.blackB,
])

/** Preset that typically unlocks a feature on AOC-style firmware. */
export function unlockPreset(code: number, caps: Capabilities | undefined): number {
  const presets = caps?.features.find((f) => f.code === VCP.colorPreset)?.values?.map((v) => v.value) ?? []
  const gain = code === VCP.gainR || code === VCP.gainG || code === VCP.gainB
  if (!gain && presets.includes(0x05)) return 0x05
  return USER_PRESET
}

async function verifyWrite(qc: QueryClient, bus: number, code: number, written: number) {
  let actual: number | undefined
  try {
    const res = await api.state(bus, [code])
    const v = res.values[hex(code)]
    if (!v || v.type === "ERR") return
    actual = v.current
  } catch {
    return
  }
  const cached = qc.getQueryData<DisplayState>(keys.state(bus))
  const preset = cached?.values[hex(VCP.colorPreset)]?.current
  if (actual === written) {
    if (preset !== undefined) unmarkLocked(bus, preset, code)
    return
  }
  qc.setQueryData<DisplayState>(keys.state(bus), (old) => patchState(old, code, actual))
  if (preset !== undefined) markLocked(bus, preset, code)
  const label = featureLabel[code] ?? hex(code)
  const presetName = preset !== undefined ? (presetInfo[preset]?.label ?? `0x${preset.toString(16)}`) : "当前"
  const caps = qc.getQueryData<Capabilities>(keys.caps(bus))
  const target = unlockPreset(code, caps)
  toast.warning(`显示器拒绝修改「${label}」`, {
    id: `locked-${bus}-${code}`,
    description: `在「${presetName}」模式下该项被锁定，已恢复为实际值 ${actual}。`,
    action:
      preset !== undefined && preset !== target
        ? {
            label: `切换到 ${presetInfo[target]?.label ?? "用户"}`,
            onClick: () => {
              void api
                .setVcp(bus, VCP.colorPreset, target)
                .then(() => qc.invalidateQueries({ queryKey: keys.state(bus) }))
                .catch((err) => toastError(err))
            },
          }
        : undefined,
  })
}

/** One-shot action against the display (reset, save, preset apply…). */
export function useDisplayAction<T>(fn: (bus: number) => Promise<T>, opts: { success?: string; refresh?: boolean } = {}) {
  const { bus } = useDisplay()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => fn(bus),
    onSuccess: () => {
      if (opts.success) toast.success(opts.success)
    },
    onError: (err) => toastError(err),
    onSettled: () => {
      if (opts.refresh !== false) {
        // Monitors need a moment after resets before they report new values.
        setTimeout(() => void qc.invalidateQueries({ queryKey: keys.state(bus) }), 600)
      }
    },
  })
}
