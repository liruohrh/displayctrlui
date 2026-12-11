import * as React from "react"
import { CheckIcon, MoreHorizontalIcon, PencilIcon, PlayIcon, PlusIcon, Trash2Icon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Field, FieldGroup, FieldLabel, FieldSet, FieldLegend, FieldDescription } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { useDisplay } from "@/hooks/display"
import { useApplyPreset, useDeletePreset, usePresets, useSavePreset } from "@/hooks/presets"
import { hex, type Preset, type Setting } from "@/lib/api"
import { sceneColor, sceneColors, sceneIcon, sceneIcons } from "@/lib/scene-style"
import { cn } from "@/lib/utils"
import { featureLabel, presetInfo, SCENE_CODES, VCP } from "@/lib/vcp"

function settingText(s: Setting) {
  if (s.code === VCP.colorPreset) return presetInfo[s.value]?.label ?? `0x${s.value.toString(16)}`
  return String(s.value)
}

const shortLabel: Record<number, string> = {
  0x10: "亮度",
  0x12: "对比度",
  0x14: "色温",
  0x62: "音量",
  0x16: "R 增益",
  0x18: "G 增益",
  0x1a: "B 增益",
  0x6c: "R 黑",
  0x6e: "G 黑",
  0x70: "B 黑",
}

export function ScenesPage() {
  const presets = usePresets()
  const apply = useApplyPreset()
  const del = useDeletePreset()
  const [editing, setEditing] = React.useState<Preset | "new" | null>(null)
  const [deleting, setDeleting] = React.useState<Preset | null>(null)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-muted-foreground">情景保存一组显示器设置，可在任何时候一键切换。</p>
        <Button onClick={() => setEditing("new")}>
          <PlusIcon data-icon="inline-start" />
          保存当前为情景
        </Button>
      </div>

      {presets.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-48 rounded-xl" />
          ))}
        </div>
      ) : !presets.data?.length ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PlayIcon />
            </EmptyMedia>
            <EmptyTitle>还没有情景</EmptyTitle>
            <EmptyDescription>把当前的亮度、色温等设置保存下来，之后一键恢复。</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={() => setEditing("new")}>保存当前为情景</Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {presets.data.map((p) => {
            const Icon = sceneIcon(p.icon)
            const color = sceneColor(p.color)
            const pending = apply.isPending && apply.variables?.id === p.id
            return (
              <Card key={p.id} className="relative">
                <div
                  aria-hidden
                  className={cn("pointer-events-none absolute inset-0 bg-gradient-to-br to-transparent to-60%", color.glow)}
                />
                <CardHeader className="relative">
                  <div className="flex items-center gap-3">
                    <span className={cn("flex size-10 items-center justify-center rounded-xl", color.chip)}>
                      <Icon className="size-5" />
                    </span>
                    <div className="flex min-w-0 flex-col">
                      <CardTitle className="truncate">{p.name}</CardTitle>
                      <CardDescription>{p.settings.length} 项设置</CardDescription>
                    </div>
                  </div>
                  <CardAction>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button variant="ghost" size="icon-sm" aria-label="更多操作">
                            <MoreHorizontalIcon />
                          </Button>
                        }
                      />
                      <DropdownMenuContent align="end">
                        <DropdownMenuGroup>
                          <DropdownMenuItem onClick={() => setEditing(p)}>
                            <PencilIcon />
                            编辑
                          </DropdownMenuItem>
                        </DropdownMenuGroup>
                        <DropdownMenuSeparator />
                        <DropdownMenuGroup>
                          <DropdownMenuItem variant="destructive" onClick={() => setDeleting(p)}>
                            <Trash2Icon />
                            删除
                          </DropdownMenuItem>
                        </DropdownMenuGroup>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </CardAction>
                </CardHeader>
                <CardContent className="relative flex flex-wrap gap-1.5">
                  {p.settings.map((s) => (
                    <Badge key={s.code} variant="outline" className="bg-background/60">
                      <span className="text-muted-foreground">{shortLabel[s.code] ?? hex(s.code)}</span>
                      {settingText(s)}
                    </Badge>
                  ))}
                </CardContent>
                <CardFooter className="relative mt-auto">
                  <Button className="w-full" variant="secondary" disabled={apply.isPending} onClick={() => apply.mutate(p)}>
                    {pending ? <Spinner data-icon="inline-start" /> : <PlayIcon data-icon="inline-start" />}
                    应用
                  </Button>
                </CardFooter>
              </Card>
            )
          })}
        </div>
      )}

      <SceneEditor
        key={editing === null ? "closed" : editing === "new" ? "new" : editing.id}
        target={editing}
        onClose={() => setEditing(null)}
      />

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除情景「{deleting?.name}」？</AlertDialogTitle>
            <AlertDialogDescription>此操作无法撤销，不会影响显示器当前的设置。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (deleting) del.mutate(deleting)
                setDeleting(null)
              }}
            >
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function SceneEditor({ target, onClose }: { target: Preset | "new" | null; onClose: () => void }) {
  const { state, has } = useDisplay()
  const save = useSavePreset()
  const existing = target && target !== "new" ? target : null

  const available = SCENE_CODES.filter(has)
  const current = (code: number) => state?.values[hex(code)]
  const readable = available.filter((c) => {
    const v = current(c)
    return v && v.type !== "ERR"
  })

  const [name, setName] = React.useState(existing?.name ?? "")
  const [icon, setIcon] = React.useState(existing?.icon ?? "sun")
  const [color, setColor] = React.useState(existing?.color ?? "sky")
  // For new scenes default to the most common settings; existing scenes keep theirs.
  const [included, setIncluded] = React.useState<Set<number>>(
    () =>
      new Set(
        existing
          ? existing.settings.map((s) => s.code)
          : readable.filter((c) => [VCP.colorPreset, VCP.brightness, VCP.contrast].includes(c as 0x10))
      )
  )
  // Existing scenes keep stored values unless the user opts to capture current ones.
  const [capture, setCapture] = React.useState(!existing)

  const valueFor = (code: number): number | undefined => {
    if (!capture && existing) {
      const s = existing.settings.find((x) => x.code === code)
      if (s) return s.value
    }
    return current(code)?.current
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const settings: Setting[] = []
    for (const code of SCENE_CODES) {
      if (!included.has(code)) continue
      const value = valueFor(code)
      if (value !== undefined) settings.push({ code, value })
    }
    save.mutate(
      { id: existing?.id, input: { name, icon, color, settings } },
      { onSuccess: () => onClose() }
    )
  }

  const rows = existing
    ? SCENE_CODES.filter((c) => readable.includes(c) || existing.settings.some((s) => s.code === c))
    : readable

  return (
    <Dialog open={target !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{existing ? "编辑情景" : "保存当前为情景"}</DialogTitle>
            <DialogDescription>选择要包含在情景中的设置项。</DialogDescription>
          </DialogHeader>

          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="scene-name">名称</FieldLabel>
              <Input
                id="scene-name"
                value={name}
                maxLength={40}
                required
                autoFocus
                placeholder="例如：夜间写代码"
                onChange={(e) => setName(e.target.value)}
              />
            </Field>

            <FieldSet>
              <FieldLegend variant="label">图标与颜色</FieldLegend>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(sceneIcons).map(([key, Icon]) => (
                  <button
                    key={key}
                    type="button"
                    aria-label={key}
                    aria-pressed={icon === key}
                    onClick={() => setIcon(key)}
                    className={cn(
                      "flex size-8 items-center justify-center rounded-lg border transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                      icon === key && cn("border-transparent", sceneColor(color).chip)
                    )}
                  >
                    <Icon className="size-4" />
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                {Object.entries(sceneColors).map(([key, c]) => (
                  <button
                    key={key}
                    type="button"
                    aria-label={key}
                    aria-pressed={color === key}
                    onClick={() => setColor(key)}
                    className={cn(
                      "flex size-6 items-center justify-center rounded-full text-white ring-offset-2 ring-offset-background outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      c.dot,
                      color === key && "ring-2 ring-foreground/60"
                    )}
                  >
                    {color === key && <CheckIcon className="size-3.5" />}
                  </button>
                ))}
              </div>
            </FieldSet>

            <FieldSet>
              <FieldLegend variant="label">包含的设置</FieldLegend>
              {existing && (
                <Field orientation="horizontal">
                  <FieldLabel htmlFor="capture" className="font-normal">
                    使用显示器当前的值覆盖
                  </FieldLabel>
                  <Switch id="capture" checked={capture} onCheckedChange={setCapture} />
                </Field>
              )}
              <FieldDescription>点击切换是否包含。数值取自{capture ? "显示器当前状态" : "已保存的情景"}。</FieldDescription>
              <div className="grid grid-cols-2 gap-2">
                {rows.map((code) => {
                  const on = included.has(code)
                  const val = valueFor(code)
                  return (
                    <button
                      key={code}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        setIncluded((prev) => {
                          const next = new Set(prev)
                          if (next.has(code)) next.delete(code)
                          else next.add(code)
                          return next
                        })
                      }
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                        on && "border-primary bg-primary/5"
                      )}
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className={cn(
                            "flex size-4 items-center justify-center rounded border",
                            on && "border-primary bg-primary text-primary-foreground"
                          )}
                        >
                          {on && <CheckIcon className="size-3" />}
                        </span>
                        {featureLabel[code] ?? hex(code)}
                      </span>
                      <span className="font-mono text-xs text-muted-foreground">
                        {val === undefined ? "—" : code === VCP.colorPreset ? (presetInfo[val]?.label ?? val) : val}
                      </span>
                    </button>
                  )
                })}
              </div>
            </FieldSet>
          </FieldGroup>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              取消
            </Button>
            <Button type="submit" disabled={!name.trim() || included.size === 0 || save.isPending}>
              {save.isPending && <Spinner data-icon="inline-start" />}
              保存
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
