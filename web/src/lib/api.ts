export type Kind = "continuous" | "noncontinuous" | "action" | "info" | "unknown"

export interface Display {
  number: number
  bus: number
  connector: string
  mfg: string
  model: string
  serial: string
}

export interface ValueName {
  value: number
  name: string
}

export interface Feature {
  code: number
  name: string
  kind: Kind
  readable: boolean
  values?: ValueName[]
}

export interface Capabilities {
  model: string
  mccsVersion: string
  commands: number[]
  features: Feature[]
}

export interface VcpValue {
  code: number
  type: "C" | "SNC" | "CNC" | "T" | "ERR"
  current: number
  max: number
  bytes?: number[]
  raw?: string
  error?: string
}

export interface DisplayState {
  bus: number
  values: Record<string, VcpValue>
  readAt: string
}

export interface Setting {
  code: number
  value: number
}

export interface Preset {
  id: string
  name: string
  icon: string
  color: string
  settings: Setting[]
  createdAt: string
  updatedAt: string
}

export type PresetInput = Pick<Preset, "name" | "icon" | "color" | "settings">

export class ApiError extends Error {
  hint?: string
  status: number
  constructor(message: string, status: number, hint?: string) {
    super(message)
    this.status = status
    this.hint = hint
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {}
  if (method !== "GET") headers["X-DisplayCtrl"] = "1"
  if (body !== undefined) headers["Content-Type"] = "application/json"
  let res: Response
  try {
    res = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError("无法连接后端服务", 0, "请确认 displayctrlui 正在运行")
  }
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new ApiError(data.error ?? `HTTP ${res.status}`, res.status, data.hint)
  }
  return data as T
}

export const hex = (code: number) => code.toString(16).toUpperCase().padStart(2, "0")

export const api = {
  info: () => request<{ demo: boolean }>("GET", "/api/info"),
  displays: (refresh = false) =>
    request<Display[]>("GET", `/api/displays${refresh ? "?refresh=1" : ""}`),
  capabilities: (bus: number) => request<Capabilities>("GET", `/api/displays/${bus}/capabilities`),
  state: (bus: number, codes?: number[]) =>
    request<DisplayState>(
      "GET",
      `/api/displays/${bus}/state${codes ? `?codes=${codes.map(hex).join(",")}` : ""}`
    ),
  setVcp: (bus: number, code: number, value: number) =>
    request<{ code: number; value: number }>("PUT", `/api/displays/${bus}/vcp/${hex(code)}`, {
      value,
    }),
  reset: (bus: number, kind: "factory" | "brightness-contrast" | "color") =>
    request<{ ok: boolean }>("POST", `/api/displays/${bus}/reset/${kind}`),
  save: (bus: number) => request<{ ok: boolean }>("POST", `/api/displays/${bus}/save`),
  presets: () => request<Preset[]>("GET", "/api/presets"),
  createPreset: (p: PresetInput) => request<Preset>("POST", "/api/presets", p),
  updatePreset: (id: string, p: PresetInput) => request<Preset>("PUT", `/api/presets/${id}`, p),
  deletePreset: (id: string) => request<void>("DELETE", `/api/presets/${id}`),
  applyPreset: (id: string, bus: number) =>
    request<{ ok: boolean; failed: string[]; ignored: string[] }>("POST", `/api/presets/${id}/apply?bus=${bus}`),
}

/**
 * Per-feature write queue: at most one request in flight per (bus, code);
 * while it runs, newer values overwrite the single pending slot. This lets
 * sliders stream changes at exactly the speed the monitor can accept.
 */
type Slot = { running: boolean; pending?: number }
const slots = new Map<string, Slot>()

export function queueWrite(
  bus: number,
  code: number,
  value: number,
  hooks: { onDone?: (value: number) => void; onError?: (err: unknown) => void; onIdle?: () => void }
) {
  const key = `${bus}:${code}`
  let slot = slots.get(key)
  if (!slot) {
    slot = { running: false }
    slots.set(key, slot)
  }
  slot.pending = value
  if (slot.running) return
  const s = slot
  s.running = true
  const loop = async () => {
    while (s.pending !== undefined) {
      const v = s.pending
      s.pending = undefined
      try {
        await api.setVcp(bus, code, v)
        hooks.onDone?.(v)
      } catch (err) {
        hooks.onError?.(err)
      }
    }
    s.running = false
    slots.delete(key)
    hooks.onIdle?.()
  }
  void loop()
}
