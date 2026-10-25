import type { AgentChatReveal, RunDisplay } from "$lib/components/replica/types";
import type { AgentPhase } from "$lib/components/scenes/decision/types";
import type { SceneClock, SceneStep } from "$lib/components/scenes/engine/types";
import type { AgentState } from "./types";
import { messageEntry } from "$lib/components/replica/chat/entries";
import { TARGETS } from "$lib/components/replica/targets";
import { AGENT_HISTORY, RUN_SETTLED } from "$lib/components/scenes/decision/product-chat";
import { buildSceneTimeline } from "$lib/components/scenes/engine/timeline";
import { PRODUCT_MESSAGES, RUN } from "$lib/story/fixtures";

export const AGENT_START_TARGET = "agent-start";

export const AGENT_THREAD_TARGET = "agent-thread";

const CHAT_ZOOM = 1.6;
const AGENT_ZOOM = 2;
const RESULT_ZOOM = 1.4;
const TAG_DELAY_MS = 400;
const TAG_RESOLVE_MS = 280;
const DOING_AT_MS = 700;
const READING_AT_MS = 1500;
const DONE_AT_MS = 500;
const BEAM_FADE_MS = 400;
const OVERLAY_EXIT_MS = 400;
const OPENING_DELAY_MS = 200;
const OPENING_STREAM_MS = 1000;
const ACTIVITY_STAGGER_MS = 340;
const ACTIVITY_REVEAL_MS = 300;
const DISCLOSURE_MS = 200;
const TEAMMATE_STAGGER_MS = 600;
const TEAMMATE_REVEAL_MS = 500;
const REACTION_DELAY_MS = 1200;
const REACTION_REVEAL_MS = 600;
const DONE_DELAY_MS = 200;
const DONE_REVEAL_MS = 500;
const PULL_REQUEST_DELAY_MS = 400;

const TEAMMATE_DELAYS = RUN.teammateMessages.map((_, index) => index * TEAMMATE_STAGGER_MS);

const STEPS = [
  { id: "frame", durationMs: 0, camera: { target: TARGETS.composer, zoom: CHAT_ZOOM } },
  { id: "ask", durationMs: 500, readHoldMs: 600 },
  { id: "start", durationMs: 600, readHoldMs: 1200 },
  {
    id: "open",
    durationMs: 500,
    readHoldMs: 300,
    click: TARGETS.runCard,
    camera: { target: AGENT_START_TARGET, zoom: AGENT_ZOOM },
  },
  { id: "work", durationMs: 600, readHoldMs: 600 },
  {
    id: "steps",
    durationMs: 300,
    readHoldMs: 1200,
    beat: false,
    click: TARGETS.agentChain,
    camera: { target: AGENT_THREAD_TARGET, zoom: AGENT_ZOOM },
  },
  { id: "team", durationMs: 1500, readHoldMs: 1700 },
  { id: "result", durationMs: 500, readHoldMs: 700, beat: false },
  {
    id: "back",
    durationMs: 900,
    readHoldMs: 1800,
    camera: {
      target: TARGETS.composer,
      zoom: RESULT_ZOOM,
      compactTarget: TARGETS.message(PRODUCT_MESSAGES.done.id),
    },
  },
] as const satisfies readonly SceneStep[];

type AgentClock = SceneClock<(typeof STEPS)[number]["id"]>;

const phaseAt = (clock: AgentClock): AgentPhase => {
  if (clock.since("back") >= DONE_AT_MS) return "done";
  if (clock.since("start") >= DOING_AT_MS) return "doing";

  return "decided";
};

const tagAt = (clock: AgentClock, step: "ask" | "start") =>
  clock.span(step, { delayMs: TAG_DELAY_MS, durationMs: TAG_RESOLVE_MS });

const runAt = (clock: AgentClock): RunDisplay => {
  if (clock.reached("back")) {
    return { ...RUN_SETTLED, beam: 1 - clock.span("back", { durationMs: BEAM_FADE_MS }) };
  }

  const running = clock.since("start");

  return {
    status: running >= READING_AT_MS ? "reading" : "starting",
    elapsed: `${Math.max(1, Math.ceil(running / 1000))}s`,
    beam: clock.span("start", { durationMs: BEAM_FADE_MS }),
  };
};

const momentAt = (clock: AgentClock, phase: AgentPhase) => [
  messageEntry({
    message: PRODUCT_MESSAGES.cutIt,
    display: { progress: clock.progress("ask"), tag: { progress: tagAt(clock, "ask"), phase } },
  }),
  messageEntry({
    message: PRODUCT_MESSAGES.onIt,
    display: {
      progress: clock.progress("start"),
      tag: { progress: tagAt(clock, "start"), phase },
      run: runAt(clock),
    },
  }),
  messageEntry({
    message: PRODUCT_MESSAGES.done,
    display: {
      progress: clock.span("back", { delayMs: DONE_DELAY_MS, durationMs: DONE_REVEAL_MS }),
      tag: { progress: 1, phase },
      pullRequest: {
        progress: clock.span("back", {
          delayMs: PULL_REQUEST_DELAY_MS,
          durationMs: DONE_REVEAL_MS,
        }),
      },
    },
  }),
];

const activityAt = (clock: AgentClock, index: number) =>
  index === 0
    ? clock.span("work", { durationMs: ACTIVITY_REVEAL_MS })
    : clock.span("steps", {
        delayMs: DISCLOSURE_MS + (index - 1) * ACTIVITY_STAGGER_MS,
        durationMs: ACTIVITY_REVEAL_MS,
      });

const chainOpenAt = (clock: AgentClock) =>
  clock.span("steps", { durationMs: DISCLOSURE_MS }) *
  (1 - clock.span("result", { durationMs: DISCLOSURE_MS }));

const revealAt = (clock: AgentClock): AgentChatReveal => ({
  opening: {
    elapsedMs: clock.since("open") - OPENING_DELAY_MS,
    durationMs: OPENING_STREAM_MS,
  },
  activities: RUN.activities.map((_, index) => activityAt(clock, index)),
  teammates: TEAMMATE_DELAYS.map((delayMs) =>
    clock.span("team", { delayMs, durationMs: TEAMMATE_REVEAL_MS }),
  ),
  reaction: clock.span("team", { delayMs: REACTION_DELAY_MS, durationMs: REACTION_REVEAL_MS }),
  result: clock.progress("result"),
});

export const AGENT_TIMELINE = buildSceneTimeline({
  id: "agent",
  steps: STEPS,
  state: (clock) => {
    const phase = phaseAt(clock);

    return {
      history: AGENT_HISTORY[phase],
      moment: momentAt(clock, phase),
      agentOpen: clock.progress("open") * (1 - clock.span("back", { durationMs: OVERLAY_EXIT_MS })),
      reveal: revealAt(clock),
      chainOpen: chainOpenAt(clock),
      agentElapsedMs: Math.min(
        clock.since("start"),
        clock.cue("result").at - clock.cue("start").at,
      ),
    } satisfies AgentState;
  },
});
