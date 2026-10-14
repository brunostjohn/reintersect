import type { PublicChatPhase } from "./statusText";
import CircleCheck from "@lucide/svelte/icons/circle-check";
import CircleDashed from "@lucide/svelte/icons/circle-dashed";
import Contrast from "@lucide/svelte/icons/contrast";
import Gavel from "@lucide/svelte/icons/gavel";
import Handshake from "@lucide/svelte/icons/handshake";
import Hourglass from "@lucide/svelte/icons/hourglass";
import MessageCircle from "@lucide/svelte/icons/message-circle";

export const PHASE_ICONS = {
  discussing: MessageCircle,
  waiting: Hourglass,
  agreed: Handshake,
  decided: Gavel,
  doing: Contrast,
  done: CircleCheck,
  quiet: CircleDashed,
} satisfies Record<PublicChatPhase, typeof Gavel>;

export const PHASE_TONES = {
  discussing: "text-muted-foreground",
  waiting: "text-amber-600 dark:text-amber-400",
  agreed: "text-emerald-600 dark:text-emerald-400",
  decided: "text-emerald-600 dark:text-emerald-400",
  doing: "text-sky-600 dark:text-sky-400",
  done: "text-muted-foreground",
  quiet: "text-muted-foreground/60",
} satisfies Record<PublicChatPhase, string>;
