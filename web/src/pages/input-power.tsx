import * as React from "react"
import {
  CableIcon,
  FactoryIcon,
  InfoIcon,
  PaletteIcon,
  PowerIcon,
  RotateCcwIcon,
  SaveIcon,
  SunMediumIcon,
  TriangleAlertIcon,
} from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { ConfirmAction } from "@/components/confirm-action"
import { useDisplay, useDisplayAction, useVcpControl } from "@/hooks/display"
import { api } from "@/lib/api"
import { cn } from "@/lib/utils"
import { powerLabel, powerModes, standardInputs, VCP } from "@/lib/vcp"

const hex2 = (v: number) => `0x${v.toString(16).padStart(2, "0")}`

export function InputPowerPage() {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <InputCard />
      <div className="flex flex-col gap-4">
        <PowerCard />
        <MaintenanceCard />
      </div>
    </div>
  )
}

function InputCard() {
  const { caps, stateLoading } = useDisplay()
  const ctl = useVcpControl(VCP.input)
  const [custom, setCustom] = React.useState("")

  if (!ctl.supported) return null
  const declared = caps?.features.find((f) => f.code === VCP.input)?.values ?? []
  const declaredSet = new Set(declared.map((v) => v.value))
  const options = [
    ...declared.map((v) => ({ value: v.value, name: standardInputs[v.value] ?? v.name, declared: true })),
    ...Object.entries(standardInputs)
      .map(([k, name]) => ({ value: Number(k), name, declared: false }))
      .filter((o) => !declaredSet.has(o.value)),
  ]
  const customValue = /^(0x)?[0-9a-f]{1,2}$/i.test(custom.trim()) ? parseInt(custom.trim().replace(/^0x/i, ""), 16) : null

  const confirmSwitch = (value: number, name: string, trigger: React.ReactElement) => (
    <ConfirmAction
      key={`${value}-${name}`}
      title={`切换到 ${name}？`}
      description="如果目标接口没有信号源，显示器会黑屏；此时当前电脑可能无法再通过 DDC 把它切回来，需要使用显示器按键。"
      confirmLabel="切换"
      icon={<CableIcon />}
      onConfirm={() => ctl.set(value)}
      trigger={trigger}
    />
  )

  return (
    <Card>
      <CardHeader>
        <CardTitle>输入源</CardTitle>
        <CardDescription>通过 DDC/CI 切换显示器的信号输入</CardDescription>
        <CardAction>
          {stateLoading ? (
            <Skeleton className="h-5 w-20" />
          ) : (
            <Badge variant="secondary">
              当前 {ctl.readable ? hex2(ctl.value ?? 0) : "未知"}
              {ctl.busy && <Spinner />}
            </Badge>
          )}
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <Alert>
          <InfoIcon />
          <AlertTitle>固件回报值可能不准确</AlertTitle>
          <AlertDescription>
            {`这台显示器的能力表只声明了 ${declared.map((d) => d.name).join("、") || "少量接口"}，实际连接 HDMI 时却可能回报其它值。下方同时列出了 MCCS 标准代码，带「已声明」标记的是显示器自己报告的。`}
          </AlertDescription>
        </Alert>
        <div className="grid grid-cols-2 gap-2">
          {options.map((o) => {
            const active = ctl.readable && ctl.value === o.value
            return confirmSwitch(
              o.value,
              o.name,
              <button
                type="button"
                disabled={active}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-xl border bg-background/50 px-3 py-2.5 text-left text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default",
                  active && "border-primary bg-primary/5 ring-1 ring-primary hover:bg-primary/5"
                )}
              >
                <span className="flex flex-col gap-0.5">
                  <span className="font-medium">{o.name}</span>
                  <span className="font-mono text-xs text-muted-foreground">{hex2(o.value)}</span>
                </span>
                {o.declared && <Badge variant="outline">已声明</Badge>}
              </button>
            )
          })}
        </div>
        <Field>
          <FieldLabel htmlFor="custom-input">自定义代码</FieldLabel>
          <div className="flex gap-2">
            <Input
              id="custom-input"
              placeholder="例如 0x11"
              className="font-mono"
              value={custom}
              aria-invalid={custom !== "" && customValue === null}
              onChange={(e) => setCustom(e.target.value)}
            />
            {confirmSwitch(
              customValue ?? 0,
              customValue === null ? "" : hex2(customValue),
              <Button variant="outline" disabled={customValue === null}>
                切换
              </Button>
            )}
          </div>
          <FieldDescription>十六进制 VCP 60 值，用于非标准接口。</FieldDescription>
        </Field>
      </CardContent>
    </Card>
  )
}

function PowerCard() {
  const { stateLoading } = useDisplay()
  const ctl = useVcpControl(VCP.power)
  if (!ctl.supported) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle>电源</CardTitle>
        <CardDescription>控制显示器的 DPM 电源状态</CardDescription>
        <CardAction>
          {stateLoading ? (
            <Skeleton className="h-5 w-16" />
          ) : (
            <Badge variant={ctl.value === 1 ? "secondary" : "outline"}>
              <span className={cn("size-1.5 rounded-full", ctl.value === 1 ? "bg-emerald-500" : "bg-amber-500")} />
              {ctl.readable ? powerLabel(ctl.value ?? 0) : "未知"}
            </Badge>
          )}
        </CardAction>
      </CardHeader>
      <CardContent className="grid grid-cols-3 gap-2">
        {powerModes.map((m) => {
          const active = ctl.value === m.value
          const button = (
            <button
              type="button"
              disabled={active || ctl.busy}
              className={cn(
                "flex flex-col items-center gap-1.5 rounded-xl border bg-background/50 px-2 py-3 text-center transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default",
                active && "border-primary bg-primary/5 ring-1 ring-primary hover:bg-primary/5"
              )}
            >
              <PowerIcon className={cn("size-5", m.value === 1 ? "text-emerald-500" : "text-muted-foreground")} />
              <span className="text-sm font-medium">{m.label}</span>
              <span className="text-[0.7rem] leading-tight text-muted-foreground">{m.hint}</span>
            </button>
          )
          if (m.value === 1) {
            return React.cloneElement(button, { key: m.value, onClick: () => ctl.set(m.value) })
          }
          return (
            <ConfirmAction
              key={m.value}
              title={`将显示器设为「${m.label}」？`}
              description="显示器会熄屏。多数型号可以再通过本页面的「开启」唤醒，但部分固件关闭后不再响应 DDC，只能按电源键。"
              confirmLabel="关闭显示器"
              destructive
              icon={<PowerIcon />}
              onConfirm={() => ctl.set(m.value)}
              trigger={button}
            />
          )
        })}
      </CardContent>
    </Card>
  )
}

function MaintenanceCard() {
  const { caps, has } = useDisplay()
  const save = useDisplayAction(api.save, { success: "设置已保存到显示器", refresh: false })
  const resetBC = useDisplayAction((bus) => api.reset(bus, "brightness-contrast"), { success: "已恢复亮度与对比度" })
  const resetColor = useDisplayAction((bus) => api.reset(bus, "color"), { success: "已恢复色彩默认值" })
  const factory = useDisplayAction((bus) => api.reset(bus, "factory"), { success: "已恢复出厂设置" })
  const canSave = caps?.commands.includes(0x0c)

  const rows: {
    show: boolean
    icon: React.ReactNode
    title: string
    desc: string
    action: React.ReactElement
  }[] = [
    {
      show: !!canSave,
      icon: <SaveIcon />,
      title: "保存当前设置",
      desc: "写入显示器非易失存储（DDC 0x0C）",
      action: (
        <Button variant="outline" size="sm" disabled={save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? <Spinner data-icon="inline-start" /> : <SaveIcon data-icon="inline-start" />}
          保存
        </Button>
      ),
    },
    {
      show: has(0x05),
      icon: <SunMediumIcon />,
      title: "恢复亮度与对比度",
      desc: "仅重置亮度、对比度",
      action: (
        <ConfirmAction
          title="恢复亮度与对比度？"
          description="亮度和对比度将恢复为出厂值。"
          confirmLabel="恢复"
          icon={<SunMediumIcon />}
          onConfirm={() => resetBC.mutate()}
          trigger={
            <Button variant="outline" size="sm" disabled={resetBC.isPending}>
              <RotateCcwIcon data-icon="inline-start" />
              恢复
            </Button>
          }
        />
      ),
    },
    {
      show: has(0x08),
      icon: <PaletteIcon />,
      title: "恢复色彩默认",
      desc: "色温预设、RGB 增益与黑电平",
      action: (
        <ConfirmAction
          title="恢复色彩默认值？"
          description="色温预设、RGB 增益和黑电平将恢复为出厂值。"
          confirmLabel="恢复"
          icon={<PaletteIcon />}
          onConfirm={() => resetColor.mutate()}
          trigger={
            <Button variant="outline" size="sm" disabled={resetColor.isPending}>
              <RotateCcwIcon data-icon="inline-start" />
              恢复
            </Button>
          }
        />
      ),
    },
    {
      show: has(0x04),
      icon: <FactoryIcon />,
      title: "恢复出厂设置",
      desc: "重置显示器的全部用户设置",
      action: (
        <ConfirmAction
          title="恢复出厂设置？"
          description="显示器的全部设置（亮度、色彩、音量、OSD 等）都将恢复为出厂状态，此操作无法撤销。"
          confirmLabel="恢复出厂"
          destructive
          icon={<TriangleAlertIcon />}
          onConfirm={() => factory.mutate()}
          trigger={
            <Button variant="destructive" size="sm" disabled={factory.isPending}>
              <FactoryIcon data-icon="inline-start" />
              恢复出厂
            </Button>
          }
        />
      ),
    },
  ]

  const visible = rows.filter((r) => r.show)
  if (!visible.length) return null

  return (
    <Card>
      <CardHeader>
        <CardTitle>维护</CardTitle>
        <CardDescription>保存与恢复显示器设置</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {visible.map((r) => (
          <div key={r.title} className="flex items-center gap-3 rounded-xl border bg-background/50 p-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground [&_svg]:size-4">
              {r.icon}
            </span>
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm font-medium">{r.title}</span>
              <span className="truncate text-xs text-muted-foreground">{r.desc}</span>
            </div>
            {r.action}
          </div>
        ))}
      </CardContent>
    </Card>
  )
}
