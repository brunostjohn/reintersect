import type { NudgeDisplay, PaneDisplay } from "$lib/components/replica/types";
import type { SceneClock, SceneStep } from "$lib/components/scenes/engine/types";
import type { DecisionPhase, DecisionState } from "./types";
import { navigationPulse } from "$lib/components/replica/base/motion";
import { messageEntry } from "$lib/components/replica/chat/entries";
import { TARGETS } from "$lib/components/replica/targets";
import { buildSceneTimeline, cubicBezier } from "$lib/components/scenes/engine/timeline";
import { CONVERSATIONS, NUDGE, PRODUCT_MESSAGES } from "$lib/story/fixtures";
import { DECISION_HISTORY } from "./product-chat";

const CHAT_ZOOM = 1.5;
const PANE_ZOOM = 1.25;
const TAG_DELAY_MS = 500;
const TAG_RESOLVE_MS = 280;
const AGREED_AT_MS = 900;
const NUDGE_EXIT_MS = 500;

const nudgeEase = cubicBezier({ x1: 0.42, y1: 0, x2: 0.58, y2: 1 });
const DECISION_DELAY_MS = 150;
const DECISION_REVEAL_MS = 450;
const HIGHLIGHT_AT_MS = DECISION_DELAY_MS + DECISION_REVEAL_MS + 250;

const STEPS = [
  { id: "frame", durationMs: 0, camera: { target: TARGETS.composer, zoom: CHAT_ZOOM } },
  { id: "ask", durationMs: 500, readHoldMs: 600, beat: false },
  { id: "agree", durationMs: 500, readHoldMs: 900 },
  { id: "nudge", durationMs: 500, readHoldMs: 1100 },
  { id: "confirm", durationMs: 400, readHoldMs: 1000, click: TARGETS.nudgeConfirm },
  {
    id: "pane",
    durationMs: 600,
    readHoldMs: 3200,
    camera: { target: TARGETS.decisionCard, zoom: PANE_ZOOM },
  },
  {
    id: "expand",
    durationMs: 500,
    readHoldMs: 1400,
    click: TARGETS.decisionToggle,
    camera: { target: TARGETS.decisionCard, zoom: PANE_ZOOM },
  },
  {
    id: "provenance",
    durationMs: 300,
    readHoldMs: 1800,
    hover: TARGETS.provenance,
    camera: { target: TARGETS.provenanceSources, compactOnly: true },
  },
] as const satisfies readonly SceneStep[];

type DecisionClock = SceneClock<(typeof STEPS)[number]["id"]>;

const phaseAt = (clock: DecisionClock): DecisionPhase => {
  if (clock.reached("pane")) return "decided";
  if (clock.since("agree") >= AGREED_AT_MS) return "agreed";

  return "discussing";
};

const tagAt = (clock: DecisionClock, step: "ask" | "agree") =>
  clock.span(step, { delayMs: TAG_DELAY_MS, durationMs: TAG_RESOLVE_MS });

const momentAt = (clock: DecisionClock, phase: DecisionPhase) => [
  messageEntry({
    message: PRODUCT_MESSAGES.thenThree,
    display: { progress: clock.progress("ask"), tag: { progress: tagAt(clock, "ask"), phase } },
  }),
  messageEntry({
    message: PRODUCT_MESSAGES.worksForMe,
    display: {
      progress: clock.progress("agree"),
      tag: { progress: tagAt(clock, "agree"), phase },
    },
  }),
];

const nudgeAt = (clock: DecisionClock): NudgeDisplay | null => {
  const exit = clock.span("pane", {
    delayMs: -NUDGE_EXIT_MS,
    durationMs: NUDGE_EXIT_MS,
    easing: nudgeEase,
  });
  if (!clock.reached("nudge") || exit >= 1) return null;

  return {
    nudge: NUDGE,
    progress: clock.progress("nudge"),
    exit,
    open: clock.progress("nudge", nudgeEase) * (1 - exit),
    phase: clock.reached("confirm") ? "writing" : "offer",
    writingProgress: clock.progress("confirm"),
  };
};

const paneAt = (clock: DecisionClock): PaneDisplay | null => {
  if (!clock.reached("pane")) return null;

  return {
    conversation: CONVERSATIONS.checklist,
    phase: "decided",
    progress: 1,
    decision: {
      progress: clock.span("pane", { delayMs: DECISION_DELAY_MS, durationMs: DECISION_REVEAL_MS }),
      expanded: clock.progress("expand"),
      provenance: clock.progress("provenance"),
      highlight: navigationPulse(clock.since("pane") - HIGHLIGHT_AT_MS),
    },
  };
};

export const DECISION_TIMELINE = buildSceneTimeline({
  id: "decision",
  steps: STEPS,
  state: (clock) => {
    const phase = phaseAt(clock);

    return {
      history: DECISION_HISTORY[phase],
      moment: momentAt(clock, phase),
      nudge: nudgeAt(clock),
      paneProgress: clock.progress("pane"),
      pane: paneAt(clock),
    } satisfies DecisionState;
  },
});
