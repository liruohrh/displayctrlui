import type { Capabilities, VcpValue } from "./api"

export const VCP = {
  brightness: 0x10,
  contrast: 0x12,
  colorPreset: 0x14,
  gainR: 0x16,
  gainG: 0x18,
  gainB: 0x1a,
  input: 0x60,
  volume: 0x62,
  blackR: 0x6c,
  blackG: 0x6e,
  blackB: 0x70,
  settings: 0xb0,
  tech: 0xb6,
  controller: 0xc8,
  firmware: 0xc9,
  power: 0xd6,
  version: 0xdf,
} as const

/** Chinese labels for well-known features. */
export const featureLabel: Record<number, string> = {
  0x02: "新控制值",
  0x04: "恢复出厂设置",
  0x05: "恢复亮度/对比度",
  0x08: "恢复色彩默认",
  0x10: "亮度",
  0x12: "对比度",
  0x14: "色温预设",
  0x16: "红色增益",
  0x18: "绿色增益",
  0x1a: "蓝色增益",
  0x60: "输入源",
  0x62: "扬声器音量",
  0x6c: "红色黑电平",
  0x6e: "绿色黑电平",
  0x70: "蓝色黑电平",
  0x87: "锐度",
  0x8d: "静音",
  0xb0: "保存/恢复设置",
  0xb6: "显示技术",
  0xc8: "控制器类型",
  0xc9: "固件版本",
  0xd6: "电源模式",
  0xdf: "VCP 版本",
  0xf8: "厂商自定义",
}

/** Codes a scene can capture. */
export const SCENE_CODES = [
  VCP.colorPreset,
  VCP.brightness,
  VCP.contrast,
  VCP.volume,
  VCP.gainR,
  VCP.gainG,
  VCP.gainB,
  VCP.blackR,
  VCP.blackG,
  VCP.blackB,
]

export const presetInfo: Record<number, { label: string; hint: string; kelvin?: number }> = {
  0x01: { label: "sRGB", hint: "标准色域", kelvin: 6500 },
  0x02: { label: "原生", hint: "面板原生" },
  0x03: { label: "4000K", hint: "暖", kelvin: 4000 },
  0x04: { label: "5000K", hint: "暖白", kelvin: 5000 },
  0x05: { label: "6500K", hint: "标准白", kelvin: 6500 },
  0x06: { label: "7500K", hint: "偏冷", kelvin: 7500 },
  0x07: { label: "8200K", hint: "冷", kelvin: 8200 },
  0x08: { label: "9300K", hint: "冷蓝", kelvin: 9300 },
  0x09: { label: "10000K", hint: "极冷", kelvin: 10000 },
  0x0b: { label: "用户", hint: "自定义 RGB" },
  0x0c: { label: "用户 2", hint: "自定义 RGB" },
  0x0d: { label: "用户 3", hint: "自定义 RGB" },
}

export const USER_PRESET = 0x0b

export const powerModes: { value: number; label: string; hint: string }[] = [
  { value: 0x01, label: "开启", hint: "正常显示" },
  { value: 0x04, label: "关闭 (DPM)", hint: "关闭背光，可通过 DDC 唤醒" },
  { value: 0x05, label: "关闭", hint: "相当于按下电源键" },
]

export const powerLabel = (v: number) =>
  ({ 1: "开启", 2: "待机", 3: "挂起", 4: "关闭 (DPM)", 5: "关闭" })[v] ?? `0x${v.toString(16)}`

/** MCCS standard input codes, offered in addition to the capabilities list. */
export const standardInputs: Record<number, string> = {
  0x01: "VGA-1",
  0x02: "VGA-2",
  0x03: "DVI-1",
  0x04: "DVI-2",
  0x0f: "DisplayPort-1",
  0x10: "DisplayPort-2",
  0x11: "HDMI-1",
  0x12: "HDMI-2",
}

const controllerVendors: Record<number, string> = {
  1: "Conexant", 2: "Genesis", 3: "Macronix", 4: "IDT", 5: "Mstar", 6: "Myson", 7: "Philips",
  8: "PixelWorks", 9: "RealTek", 10: "Sage", 11: "Silicon Image", 12: "SmartASIC",
  13: "STMicro", 17: "Samsung", 18: "Novatek", 21: "TI", 26: "Parade",
}

const techNames: Record<number, string> = {
  1: "CRT", 2: "CRT", 3: "LCD (主动矩阵)", 4: "LCoS", 5: "等离子", 6: "OLED", 7: "EL",
}

/** Human-readable value for an info/non-continuous feature. */
export function describeValue(code: number, v: VcpValue | undefined, caps?: Capabilities): string {
  if (!v) return "—"
  if (v.type === "ERR") return "不可读"
  if (v.type === "C") return `${v.current} / ${v.max}`
  const b = v.bytes ?? [0, 0, 0, v.current]
  switch (code) {
    case VCP.firmware:
    case VCP.version:
      return `${b[2]}.${b[3]}`
    case VCP.controller:
      return controllerVendors[b[3]] ?? `0x${b[3].toString(16)}`
    case VCP.tech:
      return techNames[v.current] ?? `0x${v.current.toString(16)}`
    case VCP.power:
      return powerLabel(v.current)
    case VCP.colorPreset:
      return presetInfo[v.current]?.label ?? `0x${v.current.toString(16)}`
    case VCP.input:
      return standardInputs[v.current] ?? `0x${v.current.toString(16).padStart(2, "0")}`
  }
  const named = caps?.features.find((f) => f.code === code)?.values?.find((x) => x.value === v.current)
  if (named) return named.name
  if (v.type === "CNC") return b.map((x) => x.toString(16).padStart(2, "0")).join(" ")
  return `0x${v.current.toString(16).padStart(2, "0")}`
}

/** Approximate sRGB colour of a black body at the given temperature. */
export function kelvinToRgb(k: number): [number, number, number] {
  const t = k / 100
  let r: number, g: number, b: number
  if (t <= 66) {
    r = 255
    g = 99.47 * Math.log(t) - 161.12
    b = t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04
  } else {
    r = 329.7 * Math.pow(t - 60, -0.1332)
    g = 288.12 * Math.pow(t - 60, -0.0755)
    b = 255
  }
  const c = (x: number) => Math.max(0, Math.min(255, Math.round(x)))
  return [c(r), c(g), c(b)]
}

/** Estimated white point the monitor emits, for the live preview. */
export function whitePoint(values: Record<string, VcpValue> | undefined): [number, number, number] {
  const get = (c: number) => values?.[c.toString(16).toUpperCase().padStart(2, "0")]
  const preset = get(VCP.colorPreset)?.current ?? 1
  const info = presetInfo[preset]
  if (info?.kelvin) {
    // Normalise so 6500K is neutral white.
    const [r, g, b] = kelvinToRgb(info.kelvin)
    const [nr, ng, nb] = kelvinToRgb(6500)
    const n = (x: number, d: number) => Math.min(255, Math.round((x / d) * 255))
    return [n(r, nr), n(g, ng), n(b, nb)]
  }
  const gain = (c: number) => {
    const v = get(c)
    return v && v.max ? v.current / v.max : 0.5
  }
  const m = Math.max(gain(VCP.gainR), gain(VCP.gainG), gain(VCP.gainB), 0.01)
  return [gain(VCP.gainR) / m, gain(VCP.gainG) / m, gain(VCP.gainB) / m].map((x) =>
    Math.round(x * 255)
  ) as [number, number, number]
}
