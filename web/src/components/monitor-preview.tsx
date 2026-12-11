import { cn } from "@/lib/utils"
import { hex } from "@/lib/api"
import { VCP, whitePoint } from "@/lib/vcp"
import { useDisplay } from "@/hooks/display"

/**
 * Stylised monitor whose screen glow follows the live brightness, contrast
 * and white point, giving instant visual feedback for every change.
 */
export function MonitorPreview({ className }: { className?: string }) {
  const { state } = useDisplay()
  const v = state?.values
  const get = (c: number) => v?.[hex(c)]
  const pct = (c: number, d: number) => {
    const x = get(c)
    return x && x.type === "C" && x.max ? x.current / x.max : d
  }
  const power = get(VCP.power)?.current ?? 1
  const on = power === 1
  const brightness = pct(VCP.brightness, 0.8)
  const contrast = pct(VCP.contrast, 0.5)
  const [r, g, b] = whitePoint(v)
  const lum = 0.25 + brightness * 0.75
  const screen = `rgb(${Math.round(r * lum)} ${Math.round(g * lum)} ${Math.round(b * lum)})`
  const glow = `rgb(${r} ${g} ${b} / ${0.12 + brightness * 0.45})`
  const dark = Math.round(40 * (1 - contrast))

  return (
    <div className={cn("relative flex flex-col items-center", className)}>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-6 top-4 h-3/4 rounded-full blur-3xl transition-all duration-500"
        style={{ background: on ? glow : "transparent" }}
      />
      <div className="relative w-full rounded-xl bg-neutral-900 p-2 shadow-2xl ring-1 ring-black/40 dark:bg-neutral-950 dark:ring-white/10">
        <div
          className="relative aspect-video overflow-hidden rounded-md transition-[background] duration-500"
          style={{ background: on ? screen : "#050505" }}
        >
          {on && (
            <>
              {/* Contrast hint: a gradient band from black to white */}
              <div
                className="absolute inset-x-[12%] bottom-[14%] h-[10%] rounded-sm opacity-80"
                style={{
                  background: `linear-gradient(90deg, rgb(${dark} ${dark} ${dark}), rgb(${Math.round(r * lum)} ${Math.round(g * lum)} ${Math.round(b * lum)}))`,
                }}
              />
              <div className="absolute top-[16%] left-[12%] flex w-[52%] flex-col gap-[6%]">
                <div className="h-2 w-2/3 rounded-full bg-black/25" />
                <div className="h-1.5 w-full rounded-full bg-black/15" />
                <div className="h-1.5 w-5/6 rounded-full bg-black/15" />
              </div>
              <div className="absolute top-[16%] right-[12%] aspect-square w-[18%] rounded-md bg-black/10" />
              <div className="absolute inset-0 bg-gradient-to-br from-white/20 via-transparent to-transparent" />
            </>
          )}
        </div>
        <div className="absolute bottom-0.5 left-1/2 flex -translate-x-1/2 items-center gap-1">
          <span
            className={cn(
              "size-1 rounded-full transition-colors",
              on ? "bg-sky-400 shadow-[0_0_6px] shadow-sky-400" : "bg-amber-500"
            )}
          />
        </div>
      </div>
      <div className="h-6 w-14 bg-gradient-to-b from-neutral-700 to-neutral-800 [clip-path:polygon(20%_0,80%_0,100%_100%,0_100%)]" />
      <div className="h-1.5 w-32 rounded-full bg-neutral-800 shadow-lg" />
    </div>
  )
}
