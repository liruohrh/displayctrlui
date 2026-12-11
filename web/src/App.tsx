import * as React from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  CableIcon,
  CpuIcon,
  LayoutDashboardIcon,
  MonitorIcon,
  MonitorOffIcon,
  MoonIcon,
  PaletteIcon,
  RefreshCwIcon,
  SparklesIcon,
  SunIcon,
  SunMoonIcon,
  TriangleAlertIcon,
  type LucideIcon,
} from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useTheme } from "@/components/theme-provider"
import { DisplayProvider, keys, useDisplay } from "@/hooks/display"
import { ApiError, api, type Display } from "@/lib/api"
import { cn } from "@/lib/utils"
import { AdvancedPage } from "@/pages/advanced"
import { ColorPage } from "@/pages/color"
import { InputPowerPage } from "@/pages/input-power"
import { OverviewPage } from "@/pages/overview"
import { ScenesPage } from "@/pages/scenes"

export type Page = "overview" | "color" | "scenes" | "input" | "advanced"

const pages: { id: Page; label: string; desc: string; icon: LucideIcon }[] = [
  { id: "overview", label: "概览", desc: "亮度、对比度与常用设置", icon: LayoutDashboardIcon },
  { id: "color", label: "色彩", desc: "色温预设、RGB 增益与黑电平", icon: PaletteIcon },
  { id: "scenes", label: "情景", desc: "保存并一键切换整组设置", icon: SparklesIcon },
  { id: "input", label: "输入与电源", desc: "信号源、电源状态与维护", icon: CableIcon },
  { id: "advanced", label: "高级", desc: "原始 VCP 特性读写", icon: CpuIcon },
]

function usePage(): [Page, (p: Page) => void] {
  const read = () => {
    const h = window.location.hash.replace(/^#\/?/, "") as Page
    return pages.some((p) => p.id === h) ? h : "overview"
  }
  const [page, setPage] = React.useState<Page>(read)
  React.useEffect(() => {
    const onHash = () => setPage(read())
    window.addEventListener("hashchange", onHash)
    return () => window.removeEventListener("hashchange", onHash)
  }, [])
  const go = React.useCallback((p: Page) => {
    window.location.hash = `/${p}`
    window.scrollTo({ top: 0, behavior: "smooth" })
  }, [])
  return [page, go]
}

export function App() {
  const qc = useQueryClient()
  const info = useQuery({ queryKey: keys.info, queryFn: api.info, staleTime: Infinity })
  const displays = useQuery({ queryKey: keys.displays, queryFn: () => api.displays(), staleTime: Infinity })
  const [bus, setBus] = React.useState<number | null>(() => {
    const v = localStorage.getItem("display-bus")
    return v === null ? null : Number(v)
  })
  const [redetecting, setRedetecting] = React.useState(false)

  const list = displays.data ?? []
  const selected = list.find((d) => d.bus === bus) ?? list[0]

  const chooseDisplay = (d: Display) => {
    setBus(d.bus)
    localStorage.setItem("display-bus", String(d.bus))
  }

  const redetect = async () => {
    setRedetecting(true)
    try {
      const fresh = await api.displays(true)
      qc.setQueryData(keys.displays, fresh)
      await qc.invalidateQueries({ queryKey: ["caps"] })
      await qc.invalidateQueries({ queryKey: ["state"] })
    } catch {
      await displays.refetch()
    } finally {
      setRedetecting(false)
    }
  }

  let body: React.ReactNode
  if (displays.isPending) {
    body = <LoadingShell />
  } else if (displays.isError) {
    const e = displays.error as ApiError
    body = (
      <CenteredMessage
        icon={<TriangleAlertIcon />}
        title="无法检测显示器"
        description={e.message}
        hint={e.hint}
        action={<RetryButton busy={redetecting} onClick={redetect} />}
      />
    )
  } else if (!selected) {
    body = (
      <CenteredMessage
        icon={<MonitorOffIcon />}
        title="未检测到支持 DDC/CI 的显示器"
        description="请确认显示器已连接、电源开启，并在 OSD 菜单中启用了 DDC/CI。"
        action={<RetryButton busy={redetecting} onClick={redetect} />}
      />
    )
  } else {
    body = (
      <DisplayProvider key={selected.bus} display={selected}>
        <Shell displays={list} onSelect={chooseDisplay} demo={!!info.data?.demo} redetect={redetect} redetecting={redetecting} />
      </DisplayProvider>
    )
  }

  return <div className="app-backdrop min-h-svh">{body}</div>
}

function RetryButton({ busy, onClick }: { busy: boolean; onClick: () => void }) {
  return (
    <Button onClick={onClick} disabled={busy}>
      {busy ? <Spinner data-icon="inline-start" /> : <RefreshCwIcon data-icon="inline-start" />}
      重新检测
    </Button>
  )
}

function CenteredMessage(props: {
  icon: React.ReactNode
  title: string
  description: string
  hint?: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex min-h-svh items-center justify-center p-6">
      <Empty className="max-w-md">
        <EmptyHeader>
          <EmptyMedia variant="icon">{props.icon}</EmptyMedia>
          <EmptyTitle>{props.title}</EmptyTitle>
          <EmptyDescription>{props.description}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          {props.hint && (
            <Alert className="text-left">
              <TriangleAlertIcon />
              <AlertTitle>建议</AlertTitle>
              <AlertDescription>{props.hint}</AlertDescription>
            </Alert>
          )}
          {props.action}
        </EmptyContent>
      </Empty>
    </div>
  )
}

function LoadingShell() {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-4 text-muted-foreground">
      <div className="relative">
        <MonitorIcon className="size-10" />
        <Spinner className="absolute -right-2 -bottom-2 size-4 text-primary" />
      </div>
      <p className="text-sm">正在通过 DDC/CI 检测显示器…</p>
    </div>
  )
}

function ThemeToggle() {
  const { theme, setTheme } = useTheme()
  const Icon = theme === "dark" ? MoonIcon : theme === "light" ? SunIcon : SunMoonIcon
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              render={
                <Button variant="ghost" size="icon-sm" aria-label="切换主题">
                  <Icon />
                </Button>
              }
            />
          }
        />
        <TooltipContent>主题（按 D 快速切换）</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end">
        <DropdownMenuGroup>
          <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as typeof theme)}>
            <DropdownMenuRadioItem value="light">浅色</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="dark">深色</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="system">跟随系统</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function Shell({
  displays,
  onSelect,
  demo,
  redetect,
  redetecting,
}: {
  displays: Display[]
  onSelect: (d: Display) => void
  demo: boolean
  redetect: () => void
  redetecting: boolean
}) {
  const [page, go] = usePage()
  const { display, caps, stateError, stateFetching, refetchState } = useDisplay()
  const current = pages.find((p) => p.id === page)!

  return (
    <div className="mx-auto flex min-h-svh max-w-7xl flex-col md:flex-row">
      <aside className="flex shrink-0 flex-col gap-4 border-b p-4 md:sticky md:top-0 md:h-svh md:w-64 md:border-r md:border-b-0 md:p-5">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-md shadow-primary/30">
            <MonitorIcon className="size-4.5" />
          </span>
          <div className="flex flex-col leading-tight">
            <span className="text-sm font-semibold">Display Control</span>
            <span className="text-xs text-muted-foreground">DDC/CI 显示器控制</span>
          </div>
          <div className="ml-auto md:hidden">
            <ThemeToggle />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          {displays.map((d) => {
            const active = d.bus === display.bus
            return (
              <button
                key={d.bus}
                type="button"
                onClick={() => onSelect(d)}
                className={cn(
                  "flex items-center gap-3 rounded-xl border bg-card/60 p-2.5 text-left transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                  active && "border-primary/50 bg-primary/5"
                )}
              >
                <span className="flex size-8 items-center justify-center rounded-lg bg-muted">
                  <MonitorIcon className="size-4" />
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">
                    {d.mfg} {active ? caps?.model || d.model : d.model}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {d.connector.replace(/^card\d+-/, "") || `i2c-${d.bus}`} · bus {d.bus}
                  </span>
                </span>
              </button>
            )
          })}
        </div>

        <nav className="-mx-1 flex gap-1 overflow-x-auto md:mx-0 md:flex-col md:overflow-visible">
          {pages.map((p) => {
            const Icon = p.icon
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => go(p.id)}
                aria-current={page === p.id ? "page" : undefined}
                className={cn(
                  "flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
                  page === p.id && "bg-muted text-foreground"
                )}
              >
                <Icon className="size-4" />
                {p.label}
              </button>
            )
          })}
        </nav>

        <div className="mt-auto hidden flex-col gap-3 md:flex">
          {demo && (
            <Alert>
              <SparklesIcon />
              <AlertTitle>演示模式</AlertTitle>
              <AlertDescription>正在使用模拟显示器，不会改动真实硬件。</AlertDescription>
            </Alert>
          )}
          <div className="flex items-center justify-between">
            <Button variant="ghost" size="sm" onClick={redetect} disabled={redetecting}>
              {redetecting ? <Spinner data-icon="inline-start" /> : <RefreshCwIcon data-icon="inline-start" />}
              重新检测
            </Button>
            <ThemeToggle />
          </div>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col gap-5 p-4 md:p-8">
        <header className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
              {current.label}
              {demo && (
                <Badge variant="secondary" className="md:hidden">
                  演示
                </Badge>
              )}
            </h1>
            <p className="text-sm text-muted-foreground">{current.desc}</p>
          </div>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button variant="outline" size="icon" onClick={refetchState} disabled={stateFetching} aria-label="从显示器重新读取">
                  {stateFetching ? <Spinner /> : <RefreshCwIcon />}
                </Button>
              }
            />
            <TooltipContent>从显示器重新读取</TooltipContent>
          </Tooltip>
        </header>

        {stateError instanceof Error && (
          <Alert variant="destructive">
            <TriangleAlertIcon />
            <AlertTitle>与显示器通信失败</AlertTitle>
            <AlertDescription>
              {stateError.message}
              {stateError instanceof ApiError && stateError.hint && <span className="block">{stateError.hint}</span>}
            </AlertDescription>
          </Alert>
        )}

        <div key={page} className="animate-in duration-300 fade-in-0 slide-in-from-bottom-1">
          {!caps && !stateError ? (
            <div className="grid gap-4 lg:grid-cols-5">
              <Skeleton className="h-96 rounded-xl lg:col-span-2" />
              <Skeleton className="h-96 rounded-xl lg:col-span-3" />
            </div>
          ) : page === "overview" ? (
            <OverviewPage onNavigate={go} />
          ) : page === "color" ? (
            <ColorPage />
          ) : page === "scenes" ? (
            <ScenesPage />
          ) : page === "input" ? (
            <InputPowerPage />
          ) : (
            <AdvancedPage />
          )}
        </div>
      </main>
    </div>
  )
}

export default App
