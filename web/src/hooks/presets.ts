import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { api, type Preset, type PresetInput } from "@/lib/api"
import { keys, toastError, useDisplay } from "@/hooks/display"
import { featureLabel } from "@/lib/vcp"

export function usePresets() {
  return useQuery({ queryKey: keys.presets, queryFn: api.presets })
}

export function useApplyPreset() {
  const { bus } = useDisplay()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (p: Preset) => api.applyPreset(p.id, bus),
    onSuccess: (res, p) => {
      if (res.ok) {
        toast.success(`已应用情景「${p.name}」`)
        return
      }
      const name = (c: string) => featureLabel[parseInt(c, 16)] ?? c
      const parts = []
      if (res.failed.length) parts.push(`写入失败：${res.failed.map(name).join("、")}`)
      if (res.ignored.length) parts.push(`被显示器忽略（当前色温模式下锁定）：${res.ignored.map(name).join("、")}`)
      toast.warning(`情景「${p.name}」部分应用`, { description: parts.join("；") })
    },
    onError: (err, p) => toastError(err, `应用「${p.name}」失败`),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.state(bus) }),
  })
}

export function useSavePreset() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: PresetInput }) =>
      id ? api.updatePreset(id, input) : api.createPreset(input),
    onSuccess: (p, { id }) => toast.success(id ? `已更新「${p.name}」` : `已创建情景「${p.name}」`),
    onError: (err) => toastError(err, "保存情景失败"),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.presets }),
  })
}

export function useDeletePreset() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (p: Preset) => api.deletePreset(p.id),
    onSuccess: (_, p) => toast.success(`已删除「${p.name}」`),
    onError: (err) => toastError(err, "删除失败"),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.presets }),
  })
}
