import type { SceneStep } from "$lib/components/scenes/engine/types";
import type { KnowsState } from "./types";
import { navigationPulse } from "$lib/components/replica/base/motion";
import { TARGETS } from "$lib/components/replica/targets";
import {
  buildSceneTimeline,
  CAMERA_TRAVEL_MS,
  cubicInOut,
  cubicOut,
} from "$lib/components/scenes/engine/timeline";
import { DATA_MESSAGES, SHEET } from "$lib/story/fixtures";

const MOMENT_ZOOM = 1.6;
const SHEET_ZOOM = 2.7;
const SHEET_MARGIN = 16;
const QUESTION_ENTER_MS = 400;
const HINT_ENTER_MS = 320;
const SWITCH_MS = 260;
const DIALOG_OPEN_MS = 340;
const RETURN_MS = 300;
const DIALOG_CLOSE_MS = 240;
const TAG_DELAY_MS = 650;
const TAG_RESOLVE_MS = 280;
const REACTION_DELAY_MS = 150;
const REACTION_MS = 360;

const CHAT_FRAME = { target: TARGETS.composer, zoom: MOMENT_ZOOM } as const;

const SHEET_FRAME = {
  target: TARGETS.sheetDialog,
  zoom: SHEET_ZOOM,
  align: "start",
  margin: SHEET_MARGIN,
} as const;

const STEPS = [
  {
    id: "question",
    durationMs: QUESTION_ENTER_MS,
    readHoldMs: 600,
    camera: CHAT_FRAME,
    dither: { order: 0 },
  },
  {
    id: "hint",
    durationMs: HINT_ENTER_MS,
    readHoldMs: 2200,
    camera: CHAT_FRAME,
    dither: { order: 1, find: { target: TARGETS.hintSource, strength: 1 } },
  },
  {
    id: "source",
    durationMs: SWITCH_MS,
    readHoldMs: 1800,
    click: TARGETS.hintSource,
    camera: { target: TARGETS.message(DATA_MESSAGES.funnel.id), zoom: 1 },
    dither: { find: { target: TARGETS.fileCard(SHEET.id), strength: 1 } },
  },
  {
    id: "card",
    durationMs: DIALOG_OPEN_MS,
    readHoldMs: 1200,
    click: TARGETS.fileCard(SHEET.id),
    camera: SHEET_FRAME,
    dither: { find: { target: TARGETS.sheetRows, strength: 1 } },
  },
  {
    id: "back",
    durationMs: RETURN_MS,
    readHoldMs: 1300,
    camera: CHAT_FRAME,
    dither: { find: { target: TARGETS.hintSource, strength: 1 } },
  },
] as const satisfies readonly SceneStep[];

export const KNOWS_TIMELINE = buildSceneTimeline({
  id: "knows",
  steps: STEPS,
  state: (clock): KnowsState => {
    const away = clock.reached("source") && !clock.reached("back");
    const arrive = clock.span("source", { durationMs: SWITCH_MS, easing: cubicOut });
    const leave = clock.span("back", { durationMs: RETURN_MS, easing: cubicOut });

    return {
      circle: away ? "data" : "product",
      data: arrive * (1 - leave),
      question: clock.progress("question"),
      tag: clock.span("question", { delayMs: TAG_DELAY_MS, durationMs: TAG_RESOLVE_MS }),
      hint: clock.progress("hint"),
      hintFlash: navigationPulse(clock.since("hint") - HINT_ENTER_MS),
      flash: navigationPulse(clock.since("source") - SWITCH_MS),
      sheet: clock.progress("card") * (1 - clock.span("back", { durationMs: DIALOG_CLOSE_MS })),
      scrollX: clock.span("card", {
        delayMs: DIALOG_OPEN_MS,
        durationMs: CAMERA_TRAVEL_MS,
        easing: cubicInOut,
      }),
      reaction: clock.span("back", {
        delayMs: RETURN_MS + CAMERA_TRAVEL_MS + REACTION_DELAY_MS,
        durationMs: REACTION_MS,
      }),
    };
  },
});
