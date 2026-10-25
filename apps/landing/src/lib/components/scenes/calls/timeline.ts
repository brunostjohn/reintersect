import type { SceneClock, SceneStep } from "$lib/components/scenes/engine/types";
import type { StoryPhase } from "$lib/story/types";
import type { CallsState, LineCue } from "./types";
import { TARGETS } from "$lib/components/replica/targets";
import {
  buildSceneTimeline,
  CAMERA_TRAVEL_MS,
  CURSOR_APPROACH_MS,
  cubicInOut,
  cubicOut,
} from "$lib/components/scenes/engine/timeline";
import { CALL } from "$lib/story/fixtures";
import { ITEM_CUES, ITEM_REVEAL_MS, LINE_CUES, talkMs } from "./talk";

const STAGE_ZOOM = 1.4;
const ECHO_ZOOM = 1.6;
const ITEM_ZOOM = 2.2;
const ROOM_ZOOM = 1.29;
const LEAVE_ZOOM = 1.3;
const CARD_ZOOM = 1.29;
const ECHO_REVEAL_MS = 400;
const SPEAK_LEAD_MS = 120;
const SPEAK_FADE_MS = 240;
const CALL_LENGTH_MS = 18 * 60 * 1000;
const CUT_DELAY_MS = 220;
const CUT_OUT_MS = 200;
const CUT_SWAP_MS = CUT_DELAY_MS + CUT_OUT_MS;
const CUT_HOLD_MS = 300;
const CUT_IN_MS = 320;
const SWAP_SETTLE_MS = 80;
const CUT_MS = CUT_SWAP_MS + SWAP_SETTLE_MS;
const DIP_FLOOR = 0.12;
const ENDED_DELAY_MS = 1250;
const ENDED_MS = 700;
const RECAP_READ_MS = 1700;
const TOPIC_STAGGER_MS = 250;
const TOPIC_REVEAL_MS = 500;
const GLYPH_DELAY_MS = 1300;
const GLYPH_MS = 450;
const FINAL_READ_MS = 2000;
const REQUEST_DELAY_MS = 320;
const REQUEST_REVEAL_MS = 400;
const ECHO_LEAVE_MS = 240;
const REQUEST_READ_MS = 1400;
const DO_IT_DELAY_MS = 120;
const DO_IT_MS = 520;
const DO_IT_READ_MS = 1500;
const FOLLOW_UP_DELAY_MS = 500;
const AGREE_READ_MS = 1200;
const HANDOFF_SWITCH_MS = CAMERA_TRAVEL_MS / 2;

const FOLLOW_UP_CUES = CALL.followUps.flatMap((followUp) => {
  const cue = LINE_CUES.find(({ line }) => line.id === followUp.lineId);

  return cue ? [{ followUp, step: cue.step, delayMs: cue.delayMs + FOLLOW_UP_DELAY_MS }] : [];
});

const TOPIC_CUES = CALL.topics.map((topic, index) => ({
  topic,
  delayMs: index * TOPIC_STAGGER_MS,
}));

const LAST_TOPIC_MS = TOPIC_CUES.at(-1)?.delayMs ?? 0;

const ASKED_CUE = ITEM_CUES.find(({ item }) => item.id === CALL.request.itemId);

const REQUEST_AT_MS = (ASKED_CUE?.delayMs ?? 0) + REQUEST_DELAY_MS;

const ASK_MS = Math.max(talkMs("ask"), REQUEST_AT_MS + REQUEST_REVEAL_MS);

const FILED_MS = LAST_TOPIC_MS + TOPIC_REVEAL_MS;

const RECAP_HOLD_MS = ENDED_DELAY_MS + ENDED_MS + RECAP_READ_MS - CUT_MS - CAMERA_TRAVEL_MS;

const FILED_HOLD_MS =
  GLYPH_DELAY_MS + LAST_TOPIC_MS + GLYPH_MS + FINAL_READ_MS - FILED_MS - CAMERA_TRAVEL_MS;

const STEPS = [
  {
    id: "frame",
    durationMs: 0,
    camera: { target: TARGETS.callStage, zoom: STAGE_ZOOM },
  },
  { id: "join", durationMs: talkMs("join"), readHoldMs: 700, dither: { order: 0 } },
  {
    id: "echo",
    durationMs: ECHO_REVEAL_MS,
    readHoldMs: 1300,
    camera: { target: TARGETS.callEcho, zoom: ECHO_ZOOM },
    dither: { order: 1, find: { target: TARGETS.callEcho, strength: 1 } },
  },
  { id: "ask", durationMs: ASK_MS, readHoldMs: REQUEST_READ_MS },
  {
    id: "doit",
    durationMs: DO_IT_DELAY_MS + ECHO_LEAVE_MS,
    click: TARGETS.callDoIt,
  },
  {
    id: "handoff",
    durationMs: HANDOFF_SWITCH_MS + DO_IT_MS,
    readHoldMs: DO_IT_READ_MS,
    camera: { target: TARGETS.callThisCall, zoom: ITEM_ZOOM, compactTarget: TARGETS.callEcho },
    dither: { find: { target: TARGETS.callItem(CALL.request.itemId), strength: 1 } },
  },
  {
    id: "panel",
    durationMs: 0,
    camera: {
      target: TARGETS.callRoom,
      zoom: ROOM_ZOOM,
      align: "start",
      margin: 0,
      compactTarget: TARGETS.callCaption,
    },
    dither: { find: null },
  },
  { id: "agree", durationMs: talkMs("agree"), readHoldMs: AGREE_READ_MS },
  { id: "more", durationMs: talkMs("more"), readHoldMs: 700 },
  {
    id: "exit",
    durationMs: 0,
    readHoldMs: CURSOR_APPROACH_MS,
    beat: false,
    camera: { target: TARGETS.callLeave, zoom: LEAVE_ZOOM },
  },
  {
    id: "end",
    durationMs: CUT_MS,
    readHoldMs: RECAP_HOLD_MS,
    click: TARGETS.callLeave,
    camera: { target: TARGETS.callCard, zoom: CARD_ZOOM, align: "start", margin: 0 },
  },
  {
    id: "filed",
    durationMs: FILED_MS,
    readHoldMs: FILED_HOLD_MS,
    camera: { target: TARGETS.callCard, zoom: CARD_ZOOM, align: "start", margin: 0 },
  },
] as const satisfies readonly SceneStep[];

type CallsClock = SceneClock<(typeof STEPS)[number]["id"]>;

const MORE_SPEAKER = LINE_CUES.find((cue) => cue.step === "more")?.line.person;

const TILE_CUES = CALL.people.map((person) => ({
  person,
  cues: LINE_CUES.filter((cue) => cue.line.person === person),
}));

const CHECKLIST_DELAY_MS =
  TOPIC_CUES.find(({ topic }) => topic.conversation === "checklist")?.delayMs ?? 0;

const pad = (value: number) => value.toString().padStart(2, "0");

const formatElapsed = (elapsedMs: number) => {
  const seconds = Math.max(0, Math.floor(elapsedMs / 1000));

  return `${Math.floor(seconds / 60)}:${pad(seconds % 60)}`;
};

const speakingAt = (clock: CallsClock, cue: LineCue) => {
  const start = clock.span(cue.step, {
    delayMs: cue.delayMs - SPEAK_LEAD_MS,
    durationMs: SPEAK_FADE_MS,
  });
  const stop = clock.span(cue.step, {
    delayMs: cue.delayMs + cue.typeMs,
    durationMs: SPEAK_FADE_MS,
  });

  return start * (1 - stop);
};

const tilesAt = (clock: CallsClock) =>
  TILE_CUES.map(({ person, cues }) => ({
    person,
    speaking: Math.max(0, ...cues.map((cue) => speakingAt(clock, cue))),
    muted: person === MORE_SPEAKER && !clock.reached("more"),
  }));

const captionAt = (clock: CallsClock) => {
  const cue = LINE_CUES.findLast(
    (entry) => clock.reached(entry.step) && clock.since(entry.step) >= entry.delayMs,
  );
  if (!cue) return null;

  return {
    line: cue.line,
    progress: clock.span(cue.step, { delayMs: cue.delayMs, durationMs: cue.typeMs }),
  };
};

const doItAt = (clock: CallsClock) => ({
  started: clock.span("handoff", { delayMs: HANDOFF_SWITCH_MS, durationMs: DO_IT_MS }),
  spinMs: Math.max(0, clock.since("handoff")),
  startedBy: CALL.request.startedBy,
});

const followUpLeaveAt = (clock: CallsClock, index: number) => {
  const next = FOLLOW_UP_CUES[index];

  return next ? clock.span(next.step, { delayMs: next.delayMs, durationMs: ECHO_LEAVE_MS }) : 0;
};

const requestAt = (clock: CallsClock) => {
  const progress = clock.span("ask", { delayMs: REQUEST_AT_MS, durationMs: REQUEST_REVEAL_MS });
  const leave = clock.span("doit", { delayMs: DO_IT_DELAY_MS, durationMs: ECHO_LEAVE_MS });

  return progress > 0
    ? { progress, leave, yielded: followUpLeaveAt(clock, 0), ...doItAt(clock) }
    : null;
};

const followUpsAt = (clock: CallsClock) =>
  FOLLOW_UP_CUES.flatMap(({ followUp, step, delayMs }, index) => {
    const progress = clock.span(step, { delayMs, durationMs: ECHO_REVEAL_MS });

    return progress > 0 ? [{ followUp, progress, leave: followUpLeaveAt(clock, index + 1) }] : [];
  });

const echoAt = (clock: CallsClock) =>
  clock.reached("echo")
    ? {
        progress: clock.progress("echo"),
        leave: clock.span("ask", { delayMs: REQUEST_AT_MS, durationMs: ECHO_LEAVE_MS }),
      }
    : null;

const itemsAt = (clock: CallsClock) =>
  ITEM_CUES.flatMap(({ item, step, delayMs }) => {
    const progress = clock.span(step, { delayMs, durationMs: ITEM_REVEAL_MS });
    const doIt = item.id === CALL.request.itemId ? doItAt(clock) : undefined;

    return progress > 0 ? [{ item, progress, doIt }] : [];
  });

const topicsAt = (clock: CallsClock) =>
  TOPIC_CUES.flatMap(({ topic, delayMs }) => {
    const progress = clock.span("filed", { delayMs, durationMs: TOPIC_REVEAL_MS });
    const phaseProgress = clock.span("filed", {
      delayMs: GLYPH_DELAY_MS + delayMs,
      durationMs: GLYPH_MS,
    });

    const from: StoryPhase = topic.conversation === "checklist" ? "done" : "discussing";

    return progress > 0 ? [{ topic, progress, phaseProgress, from }] : [];
  });

const checklistAt = (clock: CallsClock) => {
  const moved = clock.span("filed", {
    delayMs: GLYPH_DELAY_MS + CHECKLIST_DELAY_MS,
    durationMs: GLYPH_MS,
  });

  return moved >= 0.5 ? "agreed" : "done";
};

const dimAt = (clock: CallsClock) => {
  const out = clock.span("end", {
    delayMs: CUT_DELAY_MS,
    durationMs: CUT_OUT_MS,
    easing: cubicInOut,
  });
  const back = clock.span("end", {
    delayMs: CUT_SWAP_MS + CUT_HOLD_MS,
    durationMs: CUT_IN_MS,
    easing: cubicOut,
  });

  return 1 - (1 - DIP_FLOOR) * out * (1 - back);
};

export const CALLS_TIMELINE = buildSceneTimeline({
  id: "calls",
  steps: STEPS,
  posterBefore: "panel",
  state: (clock): CallsState => ({
    view: clock.since("end") >= CUT_SWAP_MS ? "chat" : "room",
    dim: dimAt(clock),
    checklist: checklistAt(clock),
    stage: {
      call: CALL,
      tiles: tilesAt(clock),
      echo: echoAt(clock),
      request: requestAt(clock),
      followUps: followUpsAt(clock),
      caption: captionAt(clock),
      elapsed: formatElapsed(CALL_LENGTH_MS - Math.max(0, clock.cue("end").at - clock.elapsedMs)),
    },
    panel: { items: itemsAt(clock), progress: 1 },
    card: {
      call: CALL,
      progress: 1,
      ended: clock.span("end", { delayMs: ENDED_DELAY_MS, durationMs: ENDED_MS }),
      topics: topicsAt(clock),
    },
  }),
});
