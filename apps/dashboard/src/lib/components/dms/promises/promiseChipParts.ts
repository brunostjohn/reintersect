import type { PromiseState } from "./promises";
import CalendarClock from "@lucide/svelte/icons/calendar-clock";
import CircleCheck from "@lucide/svelte/icons/circle-check";
import CircleSlash from "@lucide/svelte/icons/circle-slash";

export const PROMISE_GLYPHS = {
  open: CalendarClock,
  done: CircleCheck,
  dropped: CircleSlash,
} satisfies Record<PromiseState, typeof CalendarClock>;

export const PROMISE_CHIP_CLASS =
  "inline-flex h-6 max-w-full items-center gap-1 rounded-full border border-border/70 px-2 text-xs leading-4";
