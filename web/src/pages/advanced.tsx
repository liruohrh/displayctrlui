import * as React from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { RefreshCwIcon, SearchIcon, TriangleAlertIcon, ZapIcon } from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ConfirmAction } from "@/components/confirm-action"
import { keys, toastError, useDisplay } from "@/hooks/display"
import { api, hex, type Feature, type VcpValue } from "@/lib/api"
import { describeValue, featureLabel } from "@/lib/vcp"

const kindLabel: Record<string, string> = {
  continuous: "连续",
  noncontinuous: "枚举",
  action: "动作",
  info: "只读",
  unknown: "未知",
}

const parseHex = (s: string) => {
  const t = s.trim().replace(/^0x/i, "")
  return /^[0-9a-f]{1,2}$/i.test(t) ? parseInt(t, 16) : null
}

function useRawWrite() {
  const { bus } = useDisplay()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ code, value }: { code: number; value: number }) => api.setVcp(bus, code, value),
    onSuccess: (_, { code, value }) => toast.success(`已写入 VCP ${hex(code)} = ${value}`),
    onError: (err, { code }) => toastError(err, `写入 VCP ${hex(code)} 失败`),
    onSettled: () => setTimeout(() => void qc.invalidateQueries({ queryKey: keys.state(bus) }), 400),
  })
}

export function AdvancedPage() {
  const { caps, state, stateLoading, stateFetching, refetchState } = useDisplay()
  const write = useRawWrite()

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>VCP 特性</CardTitle>
          <CardDescription>显示器能力表中声明的全部特性及其原始值</CardDescription>
          <CardAction>
            <Button variant="outline" size="sm" onClick={refetchState} disabled={stateFetching}>
              {stateFetching ? <Spinner data-icon="inline-start" /> : <RefreshCwIcon data-icon="inline-start" />}
              重新读取
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-16">代码</TableHead>
                <TableHead>名称</TableHead>
                <TableHead className="w-16">类型</TableHead>
                <TableHead>当前值</TableHead>
                <TableHead className="w-64 text-right">写入</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!caps
                ? Array.from({ length: 6 }, (_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={5}>
                        <Skeleton className="h-5 w-full" />
                      </TableCell>
                    </TableRow>
                  ))
                : caps.features.map((f) => (
                    <FeatureRow
                      key={f.code}
                      feature={f}
                      value={state?.values[hex(f.code)]}
                      loading={stateLoading}
                      describe={(v) => describeValue(f.code, v, caps)}
                      onWrite={(value) => write.mutate({ code: f.code, value })}
                      writing={write.isPending && write.variables?.code === f.code}
                    />
                  ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <ProbeCard />
    </div>
  )
}

function FeatureRow({
  feature: f,
  value,
  loading,
  describe,
  onWrite,
  writing,
}: {
  feature: Feature
  value: VcpValue | undefined
  loading: boolean
  describe: (v: VcpValue | undefined) => string
  onWrite: (v: number) => void
  writing: boolean
}) {
  const [input, setInput] = React.useState("")
  const parsed = input.trim() === "" ? null : Number.isFinite(Number(input)) ? Number(input) : parseHex(input)
  const valid = parsed !== null && Number.isInteger(parsed) && parsed >= 0 && parsed <= 0xffff

  return (
    <TableRow>
      <TableCell className="font-mono text-xs">{hex(f.code)}</TableCell>
      <TableCell>
        <div className="flex flex-col">
          <span className="font-medium">{featureLabel[f.code] ?? f.name}</span>
          <span className="text-xs text-muted-foreground">{f.name}</span>
        </div>
      </TableCell>
      <TableCell>
        <Badge variant="outline">{kindLabel[f.kind] ?? f.kind}</Badge>
      </TableCell>
      <TableCell>
        {!f.readable ? (
          <span className="text-muted-foreground">只写</span>
        ) : loading ? (
          <Skeleton className="h-4 w-20" />
        ) : (
          <div className="flex flex-col">
            <span className={value?.type === "ERR" ? "text-muted-foreground" : "font-medium"}>{describe(value)}</span>
            {value && value.type !== "ERR" && value.type !== "C" && !(value.type === "CNC" && describe(value).includes(" ")) && (
              <span className="font-mono text-[0.7rem] text-muted-foreground">
                {value.bytes ? value.bytes.map((b) => b.toString(16).padStart(2, "0")).join(" ") : `0x${value.current.toString(16)}`}
              </span>
            )}
          </div>
        )}
      </TableCell>
      <TableCell className="text-right">
        {f.kind === "info" ? null : f.kind === "action" ? (
          <ConfirmAction
            title={`触发「${featureLabel[f.code] ?? f.name}」？`}
            description={`将向 VCP ${hex(f.code)} 写入 1。恢复类动作会立即修改显示器设置。`}
            confirmLabel="触发"
            destructive
            icon={<ZapIcon />}
            onConfirm={() => onWrite(1)}
            trigger={
              <Button variant="outline" size="sm" disabled={writing}>
                {writing ? <Spinner data-icon="inline-start" /> : <ZapIcon data-icon="inline-start" />}
                触发
              </Button>
            }
          />
        ) : (
          <div className="ml-auto flex max-w-56 items-center gap-1.5">
            {f.values?.length ? (
              <select
                className="h-7 min-w-0 flex-1 rounded-md border border-input bg-transparent px-2 text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                aria-label="选择值"
              >
                <option value="">选择…</option>
                {f.values.map((v) => (
                  <option key={v.value} value={String(v.value)}>
                    {v.name} (0x{v.value.toString(16).padStart(2, "0")})
                  </option>
                ))}
              </select>
            ) : (
              <Input
                className="h-7 min-w-0 flex-1 font-mono text-xs"
                placeholder={value?.type === "C" ? `0–${value.max}` : "值或 0x.."}
                value={input}
                aria-invalid={input !== "" && !valid}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && valid) onWrite(parsed!)
                }}
              />
            )}
            <Button size="sm" variant="secondary" disabled={!valid || writing} onClick={() => onWrite(parsed!)}>
              {writing ? <Spinner /> : "写入"}
            </Button>
          </div>
        )}
      </TableCell>
    </TableRow>
  )
}

/** Read or write any VCP code, including ones not in the capabilities string. */
function ProbeCard() {
  const { bus } = useDisplay()
  const write = useRawWrite()
  const [code, setCode] = React.useState("")
  const [value, setValue] = React.useState("")
  const [result, setResult] = React.useState<VcpValue | null>(null)
  const parsedCode = parseHex(code)
  const parsedValue = value.trim() === "" ? null : Number(value)
  const valueOk = parsedValue !== null && Number.isInteger(parsedValue) && parsedValue >= 0 && parsedValue <= 0xffff

  const read = useMutation({
    mutationFn: (c: number) => api.state(bus, [c]),
    onSuccess: (s, c) => setResult(s.values[hex(c)] ?? null),
    onError: (err) => toastError(err, "读取失败"),
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle>任意 VCP 读写</CardTitle>
        <CardDescription>探测能力表之外的特性。写入未知代码可能造成不可预期的结果。</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-[8rem_10rem_auto] sm:items-end">
          <Field>
            <FieldLabel htmlFor="probe-code">代码 (hex)</FieldLabel>
            <Input
              id="probe-code"
              className="font-mono"
              placeholder="例如 87"
              value={code}
              aria-invalid={code !== "" && parsedCode === null}
              onChange={(e) => setCode(e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="probe-value">值 (十进制)</FieldLabel>
            <Input
              id="probe-value"
              className="font-mono"
              placeholder="仅写入时需要"
              value={value}
              aria-invalid={value !== "" && !valueOk}
              onChange={(e) => setValue(e.target.value)}
            />
          </Field>
          <div className="flex gap-2">
            <Button variant="outline" disabled={parsedCode === null || read.isPending} onClick={() => read.mutate(parsedCode!)}>
              {read.isPending ? <Spinner data-icon="inline-start" /> : <SearchIcon data-icon="inline-start" />}
              读取
            </Button>
            <ConfirmAction
              title={`写入 VCP ${parsedCode === null ? "" : hex(parsedCode)}？`}
              description={`将向 VCP ${parsedCode === null ? "" : hex(parsedCode)} 写入 ${parsedValue}。请确认你了解这个代码的作用。`}
              confirmLabel="写入"
              destructive
              icon={<TriangleAlertIcon />}
              onConfirm={() => write.mutate({ code: parsedCode!, value: parsedValue! })}
              trigger={
                <Button variant="destructive" disabled={parsedCode === null || !valueOk || write.isPending}>
                  写入
                </Button>
              }
            />
          </div>
        </div>
        <FieldDescription>
          {result ? (
            <span className="font-mono">
              VCP {hex(result.code)} → {result.type}
              {result.type === "C" && ` ${result.current} / ${result.max}`}
              {result.type === "SNC" && ` 0x${result.current.toString(16).padStart(2, "0")}`}
              {result.bytes && ` [${result.bytes.map((b) => b.toString(16).padStart(2, "0")).join(" ")}]`}
              {result.error && ` (${result.error})`}
            </span>
          ) : (
            "结果会显示在这里。"
          )}
        </FieldDescription>
      </CardContent>
    </Card>
  )
}
