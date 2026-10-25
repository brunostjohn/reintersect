import type { SceneClock, SceneStep } from "$lib/components/scenes/engine/types";
import type { ChecklistStatus, WaitingState } from "./types";
import { navigationPulse } from "$lib/components/replica/base/motion";
import { TARGETS } from "$lib/components/replica/targets";
import { buildSceneTimeline, cubicInOut, cubicOut } from "$lib/components/scenes/engine/timeline";
import { PRODUCT_MESSAGES } from "$lib/story/fixtures";

const MOMENT_ZOOM = 1.6;
const STRIP_ZOOM = 1.29;
const MENTION_ENTER_MS = 400;
const WHY_OPEN_MS = 300;
const CUT_OUT_MS = 200;
const FOCUS_MS = 400;
const REPLY_ENTER_MS = 400;
const TAG_DELAY_MS = 700;
const TAG_RESOLVE_MS = 280;
const WAITING_AT_MS = 1350;
const STRIP_DELAY_MS = 480;
const STRIP_MS = 320;
const REPLY_TAG_DELAY_MS = 500;
const STATUS_MS = 450;
const HANDOFF_MS = 400;
const SETTLE_AT_MS = REPLY_TAG_DELAY_MS + TAG_RESOLVE_MS + 150;

const STILL_CURRENT = PRODUCT_MESSAGES.stillCurrent.id;

const STRIP_FRAME = { target: TARGETS.main, zoom: STRIP_ZOOM, align: "start", margin: 0 } as const;

const WAITING_FRAME = {
  target: TARGETS.composer,
  zoom: MOMENT_ZOOM,
  compactTarget: TARGETS.message(STILL_CURRENT),
} as const;

const STEPS = [
  {
    id: "mention",
    durationMs: MENTION_ENTER_MS,
    readHoldMs: 900,
    camera: { target: TARGETS.composer, zoom: MOMENT_ZOOM },
  },
  {
    id: "why",
    durationMs: WHY_OPEN_MS,
    readHoldMs: 1200,
    hover: TARGETS.status(PRODUCT_MESSAGES.whichSteps.id),
    camera: { target: TARGETS.why, zoom: MOMENT_ZOOM },
  },
  {
    id: "cut",
    durationMs: CUT_OUT_MS,
    readHoldMs: 800,
    camera: STRIP_FRAME,
  },
  {
    id: "focus",
    durationMs: FOCUS_MS,
    readHoldMs: 2000,
    click: TARGETS.catchUpWaiting,
    camera: WAITING_FRAME,
  },
  {
    id: "reply",
    durationMs: REPLY_ENTER_MS,
    readHoldMs: 1500,
    camera: {
      ...WAITING_FRAME,
      compactTarget: TARGETS.message(PRODUCT_MESSAGES.pulledTuesday.id),
    },
  },
] as const satisfies readonly SceneStep[];

type WaitingClock = SceneClock<(typeof STEPS)[number]["id"]>;

const statusAt = (clock: WaitingClock): ChecklistStatus => {
  const settled = clock.span("reply", { delayMs: SETTLE_AT_MS, durationMs: STATUS_MS });
  if (settled > 0) return { from: "waiting", to: "discussing", progress: settled };

  return {
    from: "discussing",
    to: "waiting",
    progress: clock.span("mention", { delayMs: WAITING_AT_MS, durationMs: STATUS_MS }),
  };
};

export const WAITING_TIMELINE = buildSceneTimeline({
  id: "waiting",
  steps: STEPS,
  state: (clock): WaitingState => {
    const cut = clock.since("cut") >= CUT_OUT_MS;

    return {
      viewer: cut ? "sam" : "maya",
      handoff: clock.span("cut", {
        delayMs: CUT_OUT_MS,
        durationMs: HANDOFF_MS,
        easing: cubicInOut,
      }),
      status: statusAt(clock),
      mention: clock.progress("mention"),
      mentionTag: clock.span("mention", { delayMs: TAG_DELAY_MS, durationMs: TAG_RESOLVE_MS }),
      why: cut
        ? 0
        : clock.progress("why") *
          (1 - clock.span("cut", { durationMs: CUT_OUT_MS, easing: cubicInOut })),
      catchUp: clock.span("cut", { delayMs: STRIP_DELAY_MS, durationMs: STRIP_MS }),
      pressed: clock.reached("focus"),
      focus: clock.progress("focus", cubicOut),
      flash: navigationPulse(clock.since("focus") - FOCUS_MS),
      reply: clock.progress("reply"),
      replyTag: clock.span("reply", { delayMs: REPLY_TAG_DELAY_MS, durationMs: TAG_RESOLVE_MS }),
    };
  },
});
