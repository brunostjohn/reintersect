import type { SceneStep } from "$lib/components/scenes/engine/types";
import type { RemembersState } from "./types";
import { dayEntry, messageEntry } from "$lib/components/replica/chat/entries";
import { TARGETS } from "$lib/components/replica/targets";
import { REMEMBERS_HISTORY } from "$lib/components/scenes/decision/product-chat";
import { buildSceneTimeline } from "$lib/components/scenes/engine/timeline";
import { DAY_LABELS, PRODUCT_MESSAGES } from "$lib/story/fixtures";

const CHAT_ZOOM = 1.5;
const CARD_ZOOM = 1.4;
const TAG_DELAY_MS = 500;
const TAG_RESOLVE_MS = 280;
const REPLY_ARRIVAL_MS = 300;
const REPLY_READ_MS = 2300;

const DECISION_CHIP = TARGETS.reference("decision");

const STEPS = [
  { id: "frame", durationMs: 0, camera: { target: TARGETS.composer, zoom: CHAT_ZOOM } },
  { id: "ask", durationMs: 500, readHoldMs: 500, dither: { order: 0 } },
  { id: "reply", durationMs: REPLY_ARRIVAL_MS, readHoldMs: REPLY_READ_MS },
  {
    id: "cited",
    durationMs: 0,
    readHoldMs: 900,
    dither: { order: 1, find: { target: DECISION_CHIP, strength: 1 } },
  },
  {
    id: "hover",
    durationMs: 400,
    readHoldMs: 2200,
    hover: DECISION_CHIP,
    camera: { target: TARGETS.referenceHover, zoom: CARD_ZOOM },
  },
] as const satisfies readonly SceneStep[];

export const REMEMBERS_TIMELINE = buildSceneTimeline({
  id: "remembers",
  steps: STEPS,
  state: (clock) =>
    ({
      history: REMEMBERS_HISTORY,
      moment: [
        dayEntry({ id: "day-today", label: DAY_LABELS.today, progress: clock.progress("ask") }),
        messageEntry({
          message: PRODUCT_MESSAGES.whyThree,
          display: {
            progress: clock.progress("ask"),
            tag: {
              progress: clock.span("ask", { delayMs: TAG_DELAY_MS, durationMs: TAG_RESOLVE_MS }),
              phase: "done",
            },
          },
        }),
        messageEntry({
          message: PRODUCT_MESSAGES.because,
          display: {
            progress: clock.span("reply", { durationMs: REPLY_ARRIVAL_MS }),
            tag: {
              progress: clock.span("reply", { delayMs: TAG_DELAY_MS, durationMs: TAG_RESOLVE_MS }),
              phase: "done",
            },
            referenceHover: { reference: "decision", progress: clock.progress("hover") },
          },
        }),
      ],
    }) satisfies RemembersState,
});
