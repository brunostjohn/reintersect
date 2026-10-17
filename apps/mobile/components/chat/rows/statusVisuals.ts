import type { CircleStatusIcon, ConversationPhase } from "@reintersect/effect/schema";
import type { LucideIcon } from "lucide-react-native";
import type { ThemeScheme } from "@/lib/theme";
import { CircleStatusIconSchema } from "@reintersect/effect/schema";
import { Option, Schema } from "effect";
import {
  Archive,
  Ban,
  Bug,
  CalendarClock,
  ChartLine,
  CircleCheck,
  CircleDashed,
  CircleDot,
  ClipboardCheck,
  Clock,
  Code,
  Contrast,
  Eye,
  FileText,
  Flag,
  FlaskConical,
  Gavel,
  GitBranch,
  GitMerge,
  GitPullRequest,
  Hammer,
  Hand,
  Handshake,
  Hourglass,
  Lightbulb,
  ListChecks,
  Megaphone,
  MessageCircle,
  MessagesSquare,
  Package,
  Palette,
  Pause,
  PenLine,
  Rocket,
  Scale,
  Search,
  Send,
  ShieldCheck,
  Target,
  ThumbsUp,
  TriangleAlert,
  Users,
  Wrench,
} from "lucide-react-native";
import { hslWithAlpha } from "@/lib/theme";

export const PHASE_ICONS: Record<ConversationPhase, LucideIcon> = {
  discussing: MessageCircle,
  waiting: Hourglass,
  agreed: Handshake,
  decided: Gavel,
  doing: Contrast,
  done: CircleCheck,
  quiet: CircleDashed,
};

export const STATUS_ICONS: Record<CircleStatusIcon, LucideIcon> = {
  "circle-dot": CircleDot,
  "message-circle": MessageCircle,
  "messages-square": MessagesSquare,
  lightbulb: Lightbulb,
  search: Search,
  eye: Eye,
  hourglass: Hourglass,
  clock: Clock,
  "calendar-clock": CalendarClock,
  pause: Pause,
  hand: Hand,
  "thumbs-up": ThumbsUp,
  handshake: Handshake,
  scale: Scale,
  "circle-check": CircleCheck,
  "shield-check": ShieldCheck,
  flag: Flag,
  target: Target,
  hammer: Hammer,
  wrench: Wrench,
  code: Code,
  "git-branch": GitBranch,
  "git-pull-request": GitPullRequest,
  "git-merge": GitMerge,
  "flask-conical": FlaskConical,
  bug: Bug,
  palette: Palette,
  "pen-line": PenLine,
  "file-text": FileText,
  "list-checks": ListChecks,
  "clipboard-check": ClipboardCheck,
  package: Package,
  rocket: Rocket,
  send: Send,
  megaphone: Megaphone,
  "chart-line": ChartLine,
  users: Users,
  ban: Ban,
  "triangle-alert": TriangleAlert,
  archive: Archive,
};

const statusIconFrom = Schema.decodeUnknownOption(CircleStatusIconSchema);

interface StatusIconOptions {
  readonly phase: ConversationPhase;
  readonly icon: string | null;
}

export const statusIconOf = ({ phase, icon }: StatusIconOptions) =>
  Option.match(statusIconFrom(icon), {
    onNone: () => PHASE_ICONS[phase],
    onSome: (name) => STATUS_ICONS[name],
  });

type PhaseTone =
  | { readonly kind: "accent"; readonly light: string; readonly dark: string }
  | { readonly kind: "muted"; readonly alpha: number };

const MUTED: PhaseTone = { kind: "muted", alpha: 1 };
const EMERALD: PhaseTone = { kind: "accent", light: "#059669", dark: "#34d399" };

const PHASE_TONES: Record<ConversationPhase, PhaseTone> = {
  discussing: MUTED,
  waiting: { kind: "accent", light: "#d97706", dark: "#fbbf24" },
  agreed: EMERALD,
  decided: EMERALD,
  doing: { kind: "accent", light: "#0284c7", dark: "#38bdf8" },
  done: MUTED,
  quiet: { kind: "muted", alpha: 0.6 },
};

interface PhaseToneOptions {
  readonly phase: ConversationPhase;
  readonly scheme: ThemeScheme;
  readonly mutedForeground: string;
}

export const phaseToneColor = ({ phase, scheme, mutedForeground }: PhaseToneOptions) => {
  const tone = PHASE_TONES[phase];

  if (tone.kind === "muted") {
    return tone.alpha === 1 ? mutedForeground : hslWithAlpha(mutedForeground, tone.alpha);
  }

  return scheme === "dark" ? tone.dark : tone.light;
};
