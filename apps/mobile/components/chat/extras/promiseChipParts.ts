import type { LucideIcon } from "lucide-react-native";
import type { PromiseState } from "@/components/chat/model/promises";
import { CalendarClock, CircleCheck, CircleSlash } from "lucide-react-native";

export const PROMISE_GLYPHS: Record<PromiseState, LucideIcon> = {
  open: CalendarClock,
  done: CircleCheck,
  dropped: CircleSlash,
};

export const PROMISE_GLYPH_SIZE = 12;

export const PROMISE_HIT_SLOP = { top: 8, bottom: 8 } as const;

export const PROMISE_CHIP_CLASS =
  "h-6 max-w-full flex-row items-center gap-1 rounded-full border border-border/70 px-2";

export const PROMISE_TEXT_CLASS = "min-w-0 shrink font-sans text-xs leading-4";
