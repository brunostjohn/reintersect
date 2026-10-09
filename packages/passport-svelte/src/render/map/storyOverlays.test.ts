import type { MapOverlayFrame, MapView } from "#render/frame.ts";
import type { RecordedState } from "#render/recordingContext.ts";
import type { PassportScene, ScenePerson } from "#types.ts";
import type { LabelSprites, MapPaint } from "./types";
import { describe, expect, it, vi } from "vitest";
import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
import { TAU, WEEK_MS } from "#model/constants.ts";
import { formatMonthYear } from "#model/format.ts";
import { REDUCED_INTRO_MS } from "#model/intro.ts";
import { toScene } from "#model/scene.ts";
import { recordingContext } from "#render/recordingContext.ts";
import { mapFont, mapMono, PASSPORT_THEMES } from "#render/theme.ts";
import { PERSON_LAND_MS, personAppearMs, territoryAppearMs } from "#story/timing.ts";
import { EASE_OUT, lerp } from "./curves";
import { restingLook } from "./look";
import { RING_INSET, RING_RADIUS, ringArcWidth } from "./ring";
import { createStoryOverlays } from "./storyOverlays";

const FACE = { kind: "face" } as unknown as CanvasImageSource;

vi.mock("./peopleFaces", () => ({
  createPeopleFaces: vi.fn(() => ({
    image: (memberId: string) => (memberId === "p0" ? FACE : null),
    destroy: vi.fn(),
  })),
}));

const SCENE = toScene(makePassportFixture({ ...PASSPORT_FIXTURES.typical, photos: false }));

const THEME = PASSPORT_THEMES.dark;

const VIEWPORT = { width: 1200, height: 800 };

const FIT = 300;

const PAD_PX = 7;

const SETTLED_MS = 1e9;

const OFFSET_X = 40;

const CX = VIEWPORT.width / 2 + OFFSET_X;

const CY = VIEWPORT.height / 2;

const PATH_METHODS = new Set(["moveTo", "lineTo", "arc", "quadraticCurveTo"]);

interface SpriteImage {
  readonly text: string;
  readonly font: string;
  readonly color: string;
}

const SPRITES: LabelSprites = {
  get: (_paint, { text, font, color, h }) => ({
    image: { text, font, color } as unknown as CanvasImageSource,
    width: text.length * 6 + PAD_PX * 2,
    height: h + PAD_PX * 2,
    pad: PAD_PX,
  }),
  clear: () => undefined,
};

const personOf = (memberId: string, node: number | null): ScenePerson => ({
  memberId,
  node,
  name: `Person ${memberId}`,
  avatar: null,
  score: 1,
  sharedConversations: 1,
  sharedDecisions: 0,
  sharedCalls: 0,
  directMessages: 0,
});

const [MINE_A, MINE_B, MINE_C, MINE_D] = SCENE.world.mine;

const PEOPLE = [
  personOf("p0", MINE_A),
  personOf("p1", null),
  personOf("p2", SCENE.selfIndex),
  personOf("p3", MINE_B),
  personOf("p4", MINE_C),
  personOf("p5", MINE_D),
];

const cumulative = (values: readonly number[]) =>
  Float32Array.from(values, (_, at) => values.slice(0, at + 1).reduce((sum, v) => sum + v, 0));

const STORY_SCENE: PassportScene = {
  ...SCENE,
  weeks: Float64Array.from({ length: 4 }, (_, at) => SCENE.weeks[0] + at * WEEK_MS),
  chapters: {
    people: { people: PEOPLE },
    territory: { ids: [SCENE.world.territories[2].id, 9999, SCENE.world.territories[0].id] },
    decisions: {
      shaped: 3,
      owned: 3,
      kept: 1,
      weekly: {
        shaped: cumulative([2, 0, 1, 0]),
        owned: cumulative([1, 0, 0, 2]),
        kept: cumulative([0, 0, 1, 0]),
      },
    },
  },
};

interface PaintSetup {
  readonly overlays: readonly MapOverlayFrame[];
  readonly view?: MapView;
  readonly reducedMotion?: boolean;
}

const paintOf = ({ overlays, view = { x: 0, y: 0, z: 1 }, reducedMotion = false }: PaintSetup) => {
  const recording = recordingContext();
  const scale = FIT * view.z;
  const paint: MapPaint = {
    ctx: recording.ctx,
    scene: STORY_SCENE,
    theme: THEME,
    dark: true,
    frame: {
      view,
      fit: FIT,
      nowMs: 0,
      dtMs: 16,
      introMs: REDUCED_INTRO_MS,
      zoomVelocity: 0,
      moved: false,
      focus: { shown: null, amount: 0, keep: null, sinceMs: 0 },
      look: { ...restingLook(SCENE.world.territories.length), offsetX: OFFSET_X, overlays },
    },
    viewport: VIEWPORT,
    dpr: 2,
    backingDpr: 2,
    scale,
    faceR: 40,
    reducedMotion,
    cx: CX,
    cy: CY,
    sx: (x) => CX + (x - view.x) * scale,
    sy: (y) => CY + (y - view.y) * scale,
    textWidth: (text) => text.length * 6,
    createSurface: () => null,
  };

  return { paint, recording };
};

const run = (setup: PaintSetup) => {
  const overlays = createStoryOverlays({
    scene: STORY_SCENE,
    sprites: SPRITES,
    onReady: () => undefined,
    createSurface: () => null,
  });
  const { paint, recording } = paintOf(setup);

  overlays.draw(paint);

  return { paint, recording };
};

type Recording = ReturnType<typeof recordingContext>;

interface StrokedPath {
  readonly calls: readonly unknown[][];
  readonly state: RecordedState;
}

const strokedPaths = (recording: Recording) => {
  const paths: StrokedPath[] = [];
  const open: unknown[][] = [];

  for (const { method, args, state } of recording.calls) {
    if (method === "beginPath") open.length = 0;
    if (PATH_METHODS.has(method)) open.push([method, ...args]);
    if (method === "stroke") paths.push({ calls: [...open], state });
  }

  return paths;
};

const spriteTexts = (recording: Recording) =>
  recording.callsOf("drawImage").flatMap((call) => {
    const image = call.args[0] as SpriteImage;

    return typeof image.text === "string"
      ? [{ ...image, x: Number(call.args[1]), state: call.state }]
      : [];
  });

const veilFill = (recording: Recording) => recording.callsOf("fill")[0];

describe("createStoryOverlays", () => {
  it("skips overlays at or below 0.005 alpha", () => {
    const { recording } = run({
      overlays: [{ kind: "people", alpha: 0.005, elapsedMs: SETTLED_MS }],
    });

    expect(recording.calls).toHaveLength(0);
  });

  it("plays every overlay to its end under reduced motion", () => {
    const { recording } = run({
      overlays: [{ kind: "people", alpha: 1, elapsedMs: 0 }],
      reducedMotion: true,
    });

    expect(spriteTexts(recording).map(({ text }) => text)).toEqual([
      "Person p0",
      "Person p3",
      "Person p4",
    ]);
  });
});

describe("people overlay", () => {
  it("veils the map and marks only listed people on the map who are not you", () => {
    const { recording } = run({
      overlays: [{ kind: "people", alpha: 0.5, elapsedMs: SETTLED_MS }],
    });
    const names = spriteTexts(recording);

    expect(veilFill(recording)).toMatchObject({
      args: ["evenodd"],
      state: { globalAlpha: 0.74 * 0.5, fillStyle: THEME.ground },
    });
    expect(names.map(({ text }) => text)).toEqual(["Person p0", "Person p3", "Person p4"]);
    expect(names[0]).toMatchObject({ font: mapFont(600, 13), color: THEME.fg });
    expect(names.every(({ state }) => state.globalAlpha === 0.5)).toBe(true);
    expect(recording.callsOf("clip")).toHaveLength(1);
    expect(recording.callsOf("drawImage").filter(({ args }) => args[0] === FACE)).toHaveLength(1);
  });

  it("links you to each person and lands their face 260ms after it appears", () => {
    const elapsedMs = personAppearMs(0) + 280;
    const { paint, recording } = run({ overlays: [{ kind: "people", alpha: 1, elapsedMs }] });
    const strokes = strokedPaths(recording);
    const [link, ring] = strokes;
    const x = paint.sx(SCENE.world.x[MINE_A]);
    const y = paint.sy(SCENE.world.y[MINE_A]);
    const r = lerp({ from: 10, to: 17, t: EASE_OUT(0.5) });
    const land = EASE_OUT((280 - PERSON_LAND_MS) / 380);
    const fx = paint.sx(0);
    const fy = paint.sy(0);
    const length = Math.hypot(x - fx, y - fy);

    expect(strokes).toHaveLength(2);
    expect(link.state).toMatchObject({
      strokeStyle: THEME.yours,
      lineWidth: 1.75,
      globalAlpha: 0.85,
    });
    expect(link.calls[0]).toEqual([
      "moveTo",
      expect.closeTo(fx + ((x - fx) / length) * 44, 6),
      expect.closeTo(fy + ((y - fy) / length) * 44, 6),
    ]);
    expect(ring.calls[0]).toEqual([
      "arc",
      x,
      y,
      expect.closeTo(r * lerp({ from: 0.6, to: 1, t: land }) + 1, 6),
      0,
      TAU,
    ]);
    expect(ring.state).toMatchObject({ lineWidth: 2, strokeStyle: THEME.yours });
    expect(ring.state.globalAlpha).toBeCloseTo(land, 6);
  });

  it("puts the name on the left of a marker near the right edge", () => {
    const view = { x: SCENE.world.x[MINE_A] - (VIEWPORT.width - 100 - CX) / FIT, y: 0, z: 1 };
    const { recording } = run({
      overlays: [{ kind: "people", alpha: 1, elapsedMs: SETTLED_MS }],
      view,
    });
    const [name] = spriteTexts(recording);

    expect(name.text).toBe("Person p0");
    expect(name.x + PAD_PX).toBeCloseTo(VIEWPORT.width - 100 - 17 - 8 - name.text.length * 6, 6);
  });
});

describe("territory overlay", () => {
  const CHOSEN = [SCENE.world.territories[2], SCENE.world.territories[0]];

  it("keeps wedges over the chapter's territories clear of a 0.6 veil", () => {
    const { paint, recording } = run({
      overlays: [{ kind: "territory", alpha: 0.5, elapsedMs: 0 }],
    });
    const wedge = Math.max(VIEWPORT.width, VIEWPORT.height) * 3;
    const fill = recording.calls.findIndex(({ method }) => method === "fill");
    const path = recording.calls.slice(0, fill).filter(({ method }) => method !== "save");

    expect(path.map(({ method, args }) => [method, ...args])).toEqual([
      ["beginPath"],
      ["rect", 0, 0, VIEWPORT.width, VIEWPORT.height],
      ...CHOSEN.flatMap(({ start, end }) => [
        ["moveTo", paint.sx(0), paint.sy(0)],
        ["arc", paint.sx(0), paint.sy(0), wedge, start, end],
        ["closePath"],
      ]),
    ]);
    expect(veilFill(recording)).toMatchObject({ args: ["evenodd"], state: { globalAlpha: 0.3 } });
    expect(strokedPaths(recording)).toHaveLength(0);
  });

  it("sweeps a bracket outside each chosen arc in turn", () => {
    const elapsedMs = territoryAppearMs(1) + 330;
    const { paint, recording } = run({ overlays: [{ kind: "territory", alpha: 1, elapsedMs }] });
    const brackets = strokedPaths(recording);

    expect(brackets).toHaveLength(2);
    brackets.forEach(({ calls, state }, rank) => {
      const territory = CHOSEN[rank];
      const from = territory.start + RING_INSET;
      const to = territory.end - RING_INSET;
      const sweep = EASE_OUT((elapsedMs - territoryAppearMs(rank)) / 1100);
      const radius = RING_RADIUS * FIT + ringArcWidth(territory.mine / SCENE.world.maxMine) / 2 + 7;

      expect(calls).toEqual([
        [
          "arc",
          paint.sx(0),
          paint.sy(0),
          expect.closeTo(radius, 6),
          expect.closeTo(from, 9),
          expect.closeTo(lerp({ from, to, t: sweep }), 9),
        ],
      ]);
      expect(state).toMatchObject({ strokeStyle: THEME.yours, lineWidth: 1.5, globalAlpha: 1 });
    });
  });
});

describe("decisions overlay", () => {
  const ray = (week: number, from: number, to: number) => {
    const angle = -Math.PI / 2 + ((week + 0.5) / 4) * TAU;
    const at = (reach: number) => [
      expect.closeTo(CX + Math.cos(angle) * reach, 6),
      expect.closeTo(CY + Math.sin(angle) * reach, 6),
    ];

    return [
      ["moveTo", ...at(from)],
      ["lineTo", ...at(to)],
    ];
  };

  it("stacks shaped, owned and kept per week clockwise from the top over a 0.5 veil", () => {
    const { recording } = run({
      overlays: [{ kind: "decisions", alpha: 1, elapsedMs: SETTLED_MS }],
    });
    const [yours, soft, grey, stub, stub2] = strokedPaths(recording);
    const r0 = RING_RADIUS * FIT + 10;
    const unit = 10;
    const barWidth = ((TAU * r0) / 4) * 0.5;

    expect(veilFill(recording).state.globalAlpha).toBe(0.5);
    expect(yours.state).toMatchObject({ strokeStyle: THEME.yours, lineWidth: barWidth });
    expect(yours.calls).toEqual([...ray(0, r0, r0 + 2 * unit - 1), ...ray(2, r0, r0 + unit - 1)]);
    expect(soft.state.strokeStyle).toBe(THEME.soft);
    expect(soft.calls).toEqual([
      ...ray(0, r0 + 2 * unit, r0 + 3 * unit - 1),
      ...ray(3, r0, r0 + 2 * unit - 1),
    ]);
    expect(grey.state.strokeStyle).toBe(THEME.grey);
    expect(grey.calls).toEqual(ray(2, r0 + unit, r0 + 2 * unit - 1));
    expect(stub.state).toMatchObject({ strokeStyle: THEME.faint, lineWidth: 1.5 });
    expect(stub.calls).toEqual(ray(1, r0, r0 + 3));
    expect(stub2).toBeUndefined();
  });

  it("labels the first week in uppercase mono above the bars", () => {
    const { recording } = run({
      overlays: [{ kind: "decisions", alpha: 0.8, elapsedMs: SETTLED_MS }],
    });
    const [halo] = recording.callsOf("strokeText");
    const [text] = recording.callsOf("fillText");
    const r0 = RING_RADIUS * FIT + 10;
    const label = formatMonthYear(STORY_SCENE.weeks[0]).toLocaleUpperCase();

    expect(text.args).toEqual([label, CX + 10, CY - r0 - 10 * 3 - 14]);
    expect(text.state).toMatchObject({
      font: mapMono(500, 10.5),
      fillStyle: THEME.secondary,
      globalAlpha: 0.8,
      textAlign: "left",
      textBaseline: "middle",
    });
    expect(halo.args).toEqual(text.args);
    expect(halo.state).toMatchObject({ lineWidth: 4, strokeStyle: THEME.ground });
  });

  it("grows the weeks one after another as the sweep passes", () => {
    const { recording } = run({
      overlays: [{ kind: "decisions", alpha: 1, elapsedMs: 400 + 1700 * 0.25 }],
    });
    const [yours, soft] = strokedPaths(recording);
    const r0 = RING_RADIUS * FIT + 10;

    expect(yours.calls).toEqual(ray(0, r0, r0 + 2 * 10 - 1));
    expect(soft.calls).toEqual(ray(0, r0 + 20, r0 + 30 - 1));
  });
});
