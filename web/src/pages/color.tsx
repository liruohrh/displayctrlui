import { PaletteIcon, RotateCcwIcon, SlidersHorizontalIcon } from "lucide-react"

import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ColorPresetPicker } from "@/components/color-preset-picker"
import { ConfirmAction } from "@/components/confirm-action"
import { MonitorPreview } from "@/components/monitor-preview"
import { VcpSlider } from "@/components/vcp-slider"
import { useDisplay, useDisplayAction, useVcpControl } from "@/hooks/display"
import { api } from "@/lib/api"
import { presetInfo, USER_PRESET, VCP } from "@/lib/vcp"

const channels = [
  { label: "红", accent: "[&_[data-slot=slider-range]]:bg-red-500" },
  { label: "绿", accent: "[&_[data-slot=slider-range]]:bg-emerald-500" },
  { label: "蓝", accent: "[&_[data-slot=slider-range]]:bg-blue-500" },
]

export function ColorPage() {
  const { has, caps } = useDisplay()
  const preset = useVcpControl(VCP.colorPreset)
  const userAvailable = !!caps?.features
    .find((f) => f.code === VCP.colorPreset)
    ?.values?.some((v) => v.value === USER_PRESET)
  const inUser = preset.value === USER_PRESET || !preset.supported
  const resetColor = useDisplayAction((bus) => api.reset(bus, "color"), { success: "已恢复色彩默认值" })

  const gains = [VCP.gainR, VCP.gainG, VCP.gainB]
  const blacks = [VCP.blackR, VCP.blackG, VCP.blackB]

  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <div className="flex flex-col gap-4 lg:col-span-3">
        <Card>
          <CardHeader>
            <CardTitle>色温预设</CardTitle>
            <CardDescription>sRGB 适合看图，6500K 为标准白，数值越高越偏冷</CardDescription>
          </CardHeader>
          <CardContent>
            <ColorPresetPicker />
          </CardContent>
        </Card>

        {gains.some(has) && (
          <Card>
            <CardHeader>
              <CardTitle>RGB 增益</CardTitle>
              <CardDescription>调整白点：降低蓝色增益可减少蓝光</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
              {!inUser && userAvailable && (
                <Alert>
                  <SlidersHorizontalIcon />
                  <AlertTitle>当前为「{presetInfo[preset.value ?? 0]?.label ?? "预设"}」模式</AlertTitle>
                  <AlertDescription>RGB 增益仅在用户预设下可调。</AlertDescription>
                  <AlertAction>
                    <Button size="sm" onClick={() => preset.set(USER_PRESET)}>
                      切换到用户
                    </Button>
                  </AlertAction>
                </Alert>
              )}
              {gains.map((code, i) => (
                <VcpSlider
                  key={code}
                  code={code}
                  label={`${channels[i].label}色增益`}
                  accent={channels[i].accent}
                  disabled={!inUser && userAvailable}
                />
              ))}
            </CardContent>
          </Card>
        )}

        {blacks.some(has) && (
          <Card>
            <CardHeader>
              <CardTitle>黑电平</CardTitle>
              <CardDescription>微调暗部偏色，通常保持 50 即可</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
              {blacks.map((code, i) => (
                <VcpSlider key={code} code={code} label={`${channels[i].label}色黑电平`} accent={channels[i].accent} />
              ))}
            </CardContent>
          </Card>
        )}
      </div>

      <div className="flex flex-col gap-4 lg:col-span-2">
        <Card className="lg:sticky lg:top-20">
          <CardHeader>
            <CardTitle>实时预览</CardTitle>
            <CardDescription>根据当前白点与亮度估算</CardDescription>
            {has(0x08) && (
              <CardAction>
                <ConfirmAction
                  title="恢复色彩默认值？"
                  description="色温预设、RGB 增益和黑电平将恢复为出厂值，亮度与对比度不受影响。"
                  confirmLabel="恢复"
                  icon={<PaletteIcon />}
                  onConfirm={() => resetColor.mutate()}
                  trigger={
                    <Button variant="outline" size="sm" disabled={resetColor.isPending}>
                      <RotateCcwIcon data-icon="inline-start" />
                      恢复默认
                    </Button>
                  }
                />
              </CardAction>
            )}
          </CardHeader>
          <CardContent>
            <MonitorPreview className="mx-auto w-full max-w-80 py-4" />
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
