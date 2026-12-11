import { ArrowRightIcon, ContrastIcon, SunIcon, Volume2Icon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { ColorPresetPicker } from "@/components/color-preset-picker"
import { MonitorPreview } from "@/components/monitor-preview"
import { VcpSlider } from "@/components/vcp-slider"
import { useDisplay } from "@/hooks/display"
import { useApplyPreset, usePresets } from "@/hooks/presets"
import { hex } from "@/lib/api"
import { sceneColor, sceneIcon } from "@/lib/scene-style"
import { cn } from "@/lib/utils"
import { describeValue, VCP } from "@/lib/vcp"
import type { Page } from "@/App"

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-1.5 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="truncate font-medium">{value}</span>
    </div>
  )
}

export function OverviewPage({ onNavigate }: { onNavigate: (p: Page) => void }) {
  const { display, caps, state, stateLoading } = useDisplay()
  const v = (c: number) => (stateLoading ? <Skeleton className="h-4 w-16" /> : describeValue(c, state?.values[hex(c)], caps))
  const power = state?.values[hex(VCP.power)]?.current

  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle className="text-base">
            {display.mfg} {caps?.model || display.model}
          </CardTitle>
          <CardDescription>{display.connector || `I²C 总线 ${display.bus}`}</CardDescription>
          <CardAction>
            {power === undefined ? (
              <Skeleton className="h-5 w-12" />
            ) : (
              <Badge variant={power === 1 ? "secondary" : "outline"}>
                <span className={cn("size-1.5 rounded-full", power === 1 ? "bg-emerald-500" : "bg-amber-500")} />
                {power === 1 ? "运行中" : "待机"}
              </Badge>
            )}
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          <MonitorPreview className="mx-auto w-full max-w-72 pt-2" />
          <div className="flex flex-col">
            <InfoRow label="序列号" value={<span className="font-mono text-xs">{display.serial || "—"}</span>} />
            <Separator />
            <InfoRow label="固件" value={v(VCP.firmware)} />
            <Separator />
            <InfoRow label="控制器" value={v(VCP.controller)} />
            <Separator />
            <InfoRow label="面板" value={v(VCP.tech)} />
            <Separator />
            <InfoRow label="MCCS" value={caps?.mccsVersion ?? "—"} />
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-col gap-4 lg:col-span-3">
        <Card>
          <CardHeader>
            <CardTitle>快速调节</CardTitle>
            <CardDescription>拖动即时生效，写入会自动合并以保持流畅</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-7">
            <VcpSlider code={VCP.brightness} label="亮度" icon={SunIcon} size="lg" />
            <VcpSlider code={VCP.contrast} label="对比度" icon={ContrastIcon} size="lg" />
            <VcpSlider code={VCP.volume} label="音量" icon={Volume2Icon} size="lg" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>色温</CardTitle>
            <CardDescription>选择显示器内置的白点预设</CardDescription>
          </CardHeader>
          <CardContent>
            <ColorPresetPicker />
          </CardContent>
        </Card>

        <QuickScenes onNavigate={onNavigate} />
      </div>
    </div>
  )
}

function QuickScenes({ onNavigate }: { onNavigate: (p: Page) => void }) {
  const presets = usePresets()
  const apply = useApplyPreset()
  return (
    <Card>
      <CardHeader>
        <CardTitle>情景</CardTitle>
        <CardDescription>一键切换整组设置</CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" onClick={() => onNavigate("scenes")}>
            管理
            <ArrowRightIcon data-icon="inline-end" />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {presets.isPending ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-14" />
            ))}
          </div>
        ) : presets.data?.length ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {presets.data.slice(0, 8).map((p) => {
              const Icon = sceneIcon(p.icon)
              const color = sceneColor(p.color)
              const pending = apply.isPending && apply.variables?.id === p.id
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={apply.isPending}
                  onClick={() => apply.mutate(p)}
                  className="flex items-center gap-2.5 rounded-xl border bg-background/50 p-2.5 text-left text-sm font-medium transition-all outline-none hover:-translate-y-0.5 hover:bg-muted hover:shadow-sm focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60"
                >
                  <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", color.chip)}>
                    {pending ? <Spinner /> : <Icon className="size-4" />}
                  </span>
                  <span className="truncate">{p.name}</span>
                </button>
              )
            })}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">还没有情景，去「情景」页面保存当前设置吧。</p>
        )}
      </CardContent>
    </Card>
  )
}
