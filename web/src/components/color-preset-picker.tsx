import { cn } from "@/lib/utils"
import { kelvinToRgb, presetInfo, VCP } from "@/lib/vcp"
import { useDisplay, useVcpControl } from "@/hooks/display"
import { Skeleton } from "@/components/ui/skeleton"

function swatch(value: number): string {
  const k = presetInfo[value]?.kelvin
  if (!k) return "conic-gradient(from 180deg, #ef4444, #22c55e, #3b82f6, #ef4444)"
  const [r, g, b] = kelvinToRgb(k)
  return `radial-gradient(circle at 30% 30%, #fff, rgb(${r} ${g} ${b}))`
}

export function ColorPresetPicker({ compact }: { compact?: boolean }) {
  const { caps, stateLoading } = useDisplay()
  const ctl = useVcpControl(VCP.colorPreset)
  const options = caps?.features.find((f) => f.code === VCP.colorPreset)?.values ?? []

  if (!ctl.supported) return null
  if (stateLoading) return <Skeleton className="h-16 w-full" />

  return (
    <div
      role="radiogroup"
      aria-label="色温预设"
      className={cn("grid gap-2", compact ? "grid-cols-5" : "grid-cols-3 sm:grid-cols-5")}
    >
      {options.map((o) => {
        const info = presetInfo[o.value]
        const active = ctl.value === o.value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => ctl.set(o.value)}
            className={cn(
              "group/preset flex flex-col items-center gap-1.5 rounded-xl border bg-background/50 px-2 py-2.5 text-center transition-all outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
              active && "border-primary bg-primary/5 ring-1 ring-primary hover:bg-primary/10"
            )}
          >
            <span
              className={cn(
                "size-6 rounded-full shadow-inner ring-1 ring-black/10 transition-transform group-hover/preset:scale-110",
                active && "scale-110"
              )}
              style={{ background: swatch(o.value) }}
            />
            <span className="text-xs leading-none font-medium">{info?.label ?? o.name}</span>
            {!compact && <span className="text-[0.65rem] leading-none text-muted-foreground">{info?.hint ?? ""}</span>}
          </button>
        )
      })}
    </div>
  )
}
