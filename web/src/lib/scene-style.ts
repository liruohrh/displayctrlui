import {
  BookOpenIcon,
  BriefcaseIcon,
  ClapperboardIcon,
  CoffeeIcon,
  Gamepad2Icon,
  HeartIcon,
  LeafIcon,
  MonitorIcon,
  MoonIcon,
  PaletteIcon,
  SparklesIcon,
  SunIcon,
  type LucideIcon,
} from "lucide-react"

export const sceneIcons: Record<string, LucideIcon> = {
  briefcase: BriefcaseIcon,
  "book-open": BookOpenIcon,
  clapperboard: ClapperboardIcon,
  moon: MoonIcon,
  sun: SunIcon,
  "gamepad-2": Gamepad2Icon,
  coffee: CoffeeIcon,
  palette: PaletteIcon,
  leaf: LeafIcon,
  heart: HeartIcon,
  sparkles: SparklesIcon,
  monitor: MonitorIcon,
}

/** Accent styles per scene colour. Kept as full literals so Tailwind sees them. */
export const sceneColors: Record<string, { chip: string; glow: string; dot: string }> = {
  sky: { chip: "bg-sky-500/15 text-sky-600 dark:text-sky-400", glow: "from-sky-500/20", dot: "bg-sky-500" },
  amber: { chip: "bg-amber-500/15 text-amber-600 dark:text-amber-400", glow: "from-amber-500/20", dot: "bg-amber-500" },
  violet: { chip: "bg-violet-500/15 text-violet-600 dark:text-violet-400", glow: "from-violet-500/20", dot: "bg-violet-500" },
  orange: { chip: "bg-orange-500/15 text-orange-600 dark:text-orange-400", glow: "from-orange-500/20", dot: "bg-orange-500" },
  emerald: { chip: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400", glow: "from-emerald-500/20", dot: "bg-emerald-500" },
  rose: { chip: "bg-rose-500/15 text-rose-600 dark:text-rose-400", glow: "from-rose-500/20", dot: "bg-rose-500" },
  slate: { chip: "bg-slate-500/15 text-slate-600 dark:text-slate-300", glow: "from-slate-500/20", dot: "bg-slate-500" },
}

export const sceneIcon = (name: string) => sceneIcons[name] ?? MonitorIcon
export const sceneColor = (name: string) => sceneColors[name] ?? sceneColors.slate
