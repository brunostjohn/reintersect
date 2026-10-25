import type { SceneClock, SceneSpan, SceneStep } from "$lib/components/scenes/engine/types";
import type { HeroState } from "./types";
import { TARGETS } from "$lib/components/replica/targets";
import {
  buildSceneTimeline,
  CURSOR_APPROACH_MS,
  cubicBezier,
  cubicInOut,
  cubicOut,
  enterEase,
} from "$lib/components/scenes/engine/timeline";
import { PRODUCT_MESSAGES } from "$lib/story/fixtures";
import { HERO_HISTORY } from "$lib/story/hero-history";
import {
  HERO_BOARD,
  HERO_COMPOSER,
  HERO_PREVIEW_IDS,
  heroShell,
  transcriptEntries,
} from "./entries";
import { conversationsPageAt, conversationsSteps, LENS_MS, TABLE_PAGE } from "./lens";

export const HERO_CANVAS_HEIGHT = 720;
export const HERO_MIN_VISIBILITY = 0.3;
export const MESSAGE_ENTER_MS = 420;
const TAG_DELAY_MS = 1200;
export const TAG_RESOLVE_MS = 280;

const ORDER_SETTLE_MS = 900;
const REACTION_DELAY_MS = 700;
const REACTION_MS = 320;
const TAG_ORDER_SHARE = 0.2;
const BOARD_HOLD_MS = 700;
const PREVIEW_INTENT_MS = 120;
const PREVIEW_DIM_MS = 200;
const HOVER_COLOR_MS = 150;

const colorEase = cubicBezier({ x1: 0.4, y1: 0, x2: 0.2, y2: 1 });

const PIN = { target: TARGETS.composer } as const;

const STEPS = [
  { id: "open", durationMs: 0, camera: PIN },
  { id: "watched", durationMs: MESSAGE_ENTER_MS, readHoldMs: 580, camera: PIN },
  { id: "sevenSteps", durationMs: MESSAGE_ENTER_MS, readHoldMs: 380, beat: false, camera: PIN },
  { id: "intercom", durationMs: MESSAGE_ENTER_MS, readHoldMs: 780, camera: PIN },
  { id: "alerts", durationMs: MESSAGE_ENTER_MS, readHoldMs: 580, beat: false, camera: PIN },
  { id: "lunch", durationMs: MESSAGE_ENTER_MS, readHoldMs: 780, camera: PIN },
  { id: "smallerPages", durationMs: MESSAGE_ENTER_MS, readHoldMs: 1700, beat: false, camera: PIN },
  {
    id: "preview",
    durationMs: 360,
    readHoldMs: 1500,
    hover: TARGETS.tag(PRODUCT_MESSAGES.alertsBringBack.id),
  },
  ...conversationsSteps({ boardHoldMs: BOARD_HOLD_MS, beat: true }),
  { id: "lanes", durationMs: 1600, readHoldMs: 1600, beat: false },
] as const satisfies readonly SceneStep[];

type HeroStep = (typeof STEPS)[number]["id"];

const ROW_STEPS: readonly HeroStep[] = [
  "watched",
  "sevenSteps",
  "intercom",
  "alerts",
  "lunch",
  "smallerPages",
];

const TAGGED_STEPS: readonly HeroStep[] = ["watched", "intercom", "alerts", "smallerPages"];

const tagAt = (clock: SceneClock<HeroStep>, id: HeroStep) =>
  clock.span(id, { delayMs: TAG_DELAY_MS, durationMs: TAG_RESOLVE_MS });

const hoverAt = (clock: SceneClock<HeroStep>, { delayMs = 0, ...span }: SceneSpan) =>
  clock.span("preview", { delayMs, ...span }) *
  (1 - clock.span("conversations", { delayMs: -CURSOR_APPROACH_MS, ...span }));

const lensAt = (clock: SceneClock<HeroStep>) =>
  clock.span("conversations", { durationMs: LENS_MS, easing: cubicInOut });

export const HERO_TIMELINE = buildSceneTimeline({
  id: "hero",
  steps: STEPS,
  posterBefore: "preview",
  state: (clock): HeroState => {
    const lens = lensAt(clock);
    const onPage = clock.reached("conversations");
    const hover = hoverAt(clock, { durationMs: HOVER_COLOR_MS, easing: colorEase });

    return {
      shell: heroShell({ lens: onPage ? "board" : "chat", progress: onPage ? lens : 1 }),
      chat: {
        entries: [
          ...HERO_HISTORY,
          ...transcriptEntries({
            rows: ROW_STEPS.map((id) => ({
              arrival: clock.progress(id),
              tag: tagAt(clock, id),
              hover: id === "alerts" ? hover : 0,
            })),
            reaction: clock.span("lunch", { delayMs: REACTION_DELAY_MS, durationMs: REACTION_MS }),
          }),
        ],
        focus: {
          mode: "preview",
          messageIds: HERO_PREVIEW_IDS,
          progress: hoverAt(clock, {
            delayMs: PREVIEW_INTENT_MS,
            durationMs: PREVIEW_DIM_MS,
            easing: enterEase,
          }),
        },
        composer: HERO_COMPOSER,
      },
      board: HERO_BOARD,
      boardScroll: clock.progress("lanes", cubicInOut),
      conversations: conversationsPageAt(clock, TABLE_PAGE),
    };
  },
  dither: (clock, cue) => {
    const resolved = TAGGED_STEPS.reduce(
      (sum, id) =>
        sum +
        clock.span(id, { delayMs: TAG_DELAY_MS, durationMs: ORDER_SETTLE_MS, easing: cubicOut }),
      0,
    );

    return {
      ...cue,
      order: Math.min(1, resolved * TAG_ORDER_SHARE + TAG_ORDER_SHARE * lensAt(clock)),
    };
  },
});
