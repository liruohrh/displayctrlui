import * as React from "react"
import { LockIcon, MinusIcon, PlusIcon } from "lucide-react"
import { cn } from "@/lib/utils"

import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Slider } from "@/components/ui/slider"
import { Spinner } from "@/components/ui/spinner"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { unlockPreset, useDisplay, useVcpControl } from "@/hooks/display"
import { presetInfo, VCP } from "@/lib/vcp"

interface VcpSliderProps {
  code: number
  label: string
  icon?: React.ComponentType<{ className?: string }>
  /** Tailwind classes applied to the slider track fill, e.g. for RGB channels. */
  accent?: string
  size?: "default" | "lg"
  disabled?: boolean
  /** Called before the first write of a drag (e.g. to switch to the user preset). */
  onBeforeChange?: () => void
}

export function VcpSlider({ code, label, icon: Icon, accent, size = "default", disabled, onBeforeChange }: VcpSliderProps) {
  const { stateLoading } = useDisplay()
  const ctl = useVcpControl(code)
  const dragging = React.useRef(false)

  if (!ctl.supported) return null
  if (stateLoading) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-2 w-full" />
      </div>
    )
  }

  const value = ctl.value ?? 0
  const off = disabled || !ctl.readable
  const change = (v: number) => {
    if (!dragging.current) {
      dragging.current = true
      onBeforeChange?.()
    }
    ctl.set(Math.max(0, Math.min(ctl.max, Math.round(v))))
  }

  return (
    <div className={cn("group/vcp flex flex-col", size === "lg" ? "gap-4" : "gap-2.5")}>
      <div className="flex items-center gap-2">
        {Icon && (
          <span
            className={cn(
              "flex items-center justify-center rounded-lg bg-muted text-muted-foreground",
              size === "lg" ? "size-9" : "size-7"
            )}
          >
            <Icon className={size === "lg" ? "size-4.5" : "size-3.5"} />
          </span>
        )}
        <span className={cn("font-medium", size === "lg" ? "text-sm" : "text-[0.8rem]")}>{label}</span>
        {ctl.busy && <Spinner className="size-3 text-muted-foreground" />}
        {ctl.locked && <LockedBadge code={code} />}
        <div className="ml-auto flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon-xs"
            disabled={off || value <= 0}
            onClick={() => {
              dragging.current = false
              change(value - 1)
            }}
            aria-label={`${label}减小`}
          >
            <MinusIcon />
          </Button>
          <span
            className={cn(
              "min-w-10 text-center font-mono tabular-nums",
              size === "lg" ? "text-2xl font-semibold tracking-tight" : "text-sm"
            )}
          >
            {off && !ctl.readable ? "—" : value}
          </span>
          <Button
            variant="ghost"
            size="icon-xs"
            disabled={off || value >= ctl.max}
            onClick={() => {
              dragging.current = false
              change(value + 1)
            }}
            aria-label={`${label}增大`}
          >
            <PlusIcon />
          </Button>
        </div>
      </div>
      <Slider
        className={cn(size === "lg" && "vcp-slider-lg", accent)}
        value={[value]}
        max={ctl.max}
        step={1}
        disabled={off}
        aria-label={label}
        onValueChange={(v) => change(Array.isArray(v) ? v[0] : v)}
        onValueCommitted={() => {
          dragging.current = false
        }}
      />
    </div>
  )
}

/** Shown when the monitor refused writes to this feature in the current preset. */
function LockedBadge({ code }: { code: number }) {
  const { caps } = useDisplay()
  const preset = useVcpControl(VCP.colorPreset)
  const target = unlockPreset(code, caps)
  const current = presetInfo[preset.value ?? 0]?.label ?? "当前"
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            onClick={() => preset.set(target)}
            className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[0.7rem] font-medium text-amber-600 transition-colors hover:bg-amber-500/25 dark:text-amber-400"
          >
            <LockIcon className="size-3" />
            已锁定 · 切换到 {presetInfo[target]?.label ?? "用户"}
          </button>
        }
      />
      <TooltipContent>显示器在「{current}」模式下不允许修改此项，点击切换色温预设以解锁</TooltipContent>
    </Tooltip>
  )
}
