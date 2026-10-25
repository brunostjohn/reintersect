import type { SceneStep } from "$lib/components/scenes/engine/types";
import type { HeroConversations } from "./types";
import { TARGETS } from "$lib/components/replica/targets";
import { clamp01, cubicOut } from "$lib/components/scenes/engine/timeline";

type PageStep = "conversations" | "display" | "board";

interface PageClock {
  since: (id: PageStep) => number;
  reached: (id: PageStep) => boolean;
}

interface ConversationsStepsOptions {
  boardHoldMs: number;
  beat: boolean;
}

export const LENS_MS = 700;
const LENS_LEAD_MS = 200;

const TABLE_HOLD_MS = 450;
const MENU_MS = 150;
const MENU_HOLD_MS = 450;
const HOVER_LEAD_MS = 180;
const HIGHLIGHT_AT_MS = MENU_MS + MENU_HOLD_MS - HOVER_LEAD_MS;

export const TABLE_PAGE: HeroConversations = { display: "table", menu: null };

export const conversationsSteps = ({ boardHoldMs, beat }: ConversationsStepsOptions) =>
  [
    {
      id: "conversations",
      durationMs: LENS_LEAD_MS,
      readHoldMs: TABLE_HOLD_MS,
      beat: false,
      click: TARGETS.subnav("conversations"),
      camera: { target: TARGETS.conversations },
    },
    {
      id: "display",
      durationMs: MENU_MS,
      readHoldMs: MENU_HOLD_MS,
      beat: false,
      click: TARGETS.conversationsDisplay,
    },
    {
      id: "board",
      durationMs: LENS_LEAD_MS,
      readHoldMs: boardHoldMs,
      beat,
      click: TARGETS.displayOption("board"),
    },
  ] as const satisfies readonly SceneStep[];

export const conversationsPageAt = (
  clock: PageClock,
  before: HeroConversations,
): HeroConversations => {
  if (!clock.reached("conversations")) return before;
  if (!clock.reached("display")) return TABLE_PAGE;
  if (!clock.reached("board")) {
    const open = clock.since("display");

    return {
      display: "table",
      menu: {
        progress: cubicOut(open / MENU_MS),
        highlighted: open >= HIGHLIGHT_AT_MS ? "board" : null,
      },
    };
  }

  const picked = clock.since("board");
  const closing = 1 - clamp01(picked / MENU_MS);

  return {
    display: picked >= MENU_MS ? "board" : "table",
    menu: closing > 0 ? { progress: closing, highlighted: "board" } : null,
  };
};
