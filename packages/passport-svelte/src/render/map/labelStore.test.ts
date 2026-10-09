import type { Viewport } from "#geometry/types.ts";
import type { MapFocusFrame } from "#render/frame.ts";
import type {
  LabelAnchor,
  LabelBox,
  LabelCandidate,
  LabelDim,
  LabelGuard,
  LabelSprites,
  LabelStore,
  MapPaint,
} from "./types";
import { describe, expect, it } from "vitest";
import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
import { toScene } from "#model/scene.ts";
import { recordingContext } from "#render/recordingContext.ts";
import { PASSPORT_THEMES } from "#render/theme.ts";
import { EASE_OUT, lerp } from "./curves";
import { drawFocusLinks, drawFocusRing, focusLabelDim } from "./focusPass";
import { createLabelStore } from "./labelStore";
import { restingLook } from "./look";

const VIEWPORT = { width: 1200, height: 800 };

const SCENE = toScene(makePassportFixture(PASSPORT_FIXTURES.thin));

const CHAR_PX = 6;

const PAD_PX = 7;

const FRAME_MS = 16.7;

const FIT = 288;

interface SpriteImage {
  readonly text: string;
}

const SPRITES: LabelSprites = {
  get: (_paint, { text, h }) => ({
    image: { text } as unknown as CanvasImageSource,
    width: text.length * CHAR_PX + PAD_PX * 2,
    height: h + PAD_PX * 2,
    pad: PAD_PX,
  }),
  clear: () => undefined,
};

const NO_FOCUS: MapFocusFrame = { shown: null, amount: 0, keep: null, sinceMs: 0 };

interface PaintOptions {
  readonly z?: number;
  readonly zoomVelocity?: number;
  readonly dtMs?: number;
  readonly viewport?: Viewport;
  readonly focus?: MapFocusFrame;
  readonly offsetX?: number;
}

const paintOf = (ctx: CanvasRenderingContext2D, options: PaintOptions = {}): MapPaint => {
  const {
    z = 2,
    zoomVelocity = 0,
    dtMs = FRAME_MS,
    viewport = VIEWPORT,
    focus = NO_FOCUS,
    offsetX = 0,
  } = options;
  const cx = viewport.width / 2 + offsetX;
  const cy = viewport.height / 2;

  return {
    ctx,
    scene: SCENE,
    theme: PASSPORT_THEMES.dark,
    dark: true,
    frame: {
      view: { x: 0, y: 0, z },
      fit: FIT,
      nowMs: 0,
      dtMs,
      introMs: 1e9,
      zoomVelocity,
      moved: true,
      focus,
      look: { ...restingLook(SCENE.world.territories.length), offsetX },
    },
    viewport,
    dpr: 2,
    backingDpr: 2,
    scale: FIT * z,
    faceR: 40,
    reducedMotion: false,
    cx,
    cy,
    sx: (x) => cx + x * FIT * z,
    sy: (y) => cy + y * FIT * z,
    textWidth: (text) => text.length * CHAR_PX,
    createSurface: () => null,
  };
};

const candidate = (key: string, overrides: Partial<LabelCandidate> = {}): LabelCandidate => ({
  key,
  anchor: key,
  text: `Label ${key}`,
  font: "12px test",
  color: "#fafafa",
  h: 14,
  rank: 1,
  ...overrides,
});

interface Selection {
  readonly candidates: readonly LabelCandidate[];
  readonly blockers?: readonly LabelBox[];
  readonly guard?: LabelGuard | null;
}

interface StepOptions {
  readonly anchors: Readonly<Record<string, LabelAnchor>>;
  readonly selection?: Selection;
  readonly paint?: PaintOptions;
  readonly dim?: LabelDim;
}

interface DrawnLabel {
  readonly text: string;
  readonly x0: number;
  readonly y0: number;
  readonly alpha: number;
}

const step = (labels: LabelStore, { anchors, selection, paint, dim = () => 1 }: StepOptions) => {
  const recording = recordingContext();
  const frame = paintOf(recording.ctx, paint);

  labels.beginFrame();

  for (const [key, anchor] of Object.entries(anchors)) labels.anchor(key, anchor);

  if (selection !== undefined) {
    labels.select(frame, { blockers: [], guard: null, ...selection });
  }

  const settling = labels.update(frame);

  labels.draw(frame, dim);

  const drawn: DrawnLabel[] = recording.callsOf("drawImage").map(({ args, state }) => ({
    text: (args[0] as SpriteImage).text,
    x0: Number(args[1]) + PAD_PX,
    y0: Number(args[2]) + PAD_PX,
    alpha: state.globalAlpha,
  }));

  return { settling, drawn, recording };
};

const settle = (labels: LabelStore, options: StepOptions, frames = 200) =>
  Array.from({ length: frames }, () => step(labels, options)).at(-1);

const store = () =>
  createLabelStore({ depth: true, fadeInMs: 260, fadeOutMs: 120, sprites: SPRITES });

const projected = (anchor: LabelAnchor, viewport = VIEWPORT) => ({
  x: anchor.x + (anchor.x - viewport.width / 2) * 0.035,
  y: anchor.y + (anchor.y - viewport.height / 2) * 0.035,
});

const ANCHOR = { x: 900, y: 500, r: 4 };

const OTHERS = Array.from(SCENE.world.others);

const linkedTo = (node: number) => {
  const { offsets, neighbours } = SCENE.adjacency;
  const linked = neighbours.subarray(offsets[node], offsets[node + 1]);

  return [...new Set(linked)].filter((other) => other !== SCENE.selfIndex && other !== node);
};

const FOCUSED = OTHERS.find((node) => linkedTo(node).length >= 2) ?? -1;

describe("label placement", () => {
  it("places a new label right of its dot on the parallax plane and slides it in along the ray", () => {
    const labels = store();
    const first = step(labels, {
      anchors: { a: ANCHOR },
      selection: { candidates: [candidate("a")] },
    });
    const at = projected(ANCHOR);
    const alpha = 1 - Math.exp(-FRAME_MS / 260);
    const ray = Math.hypot(300, 100);
    const slide = (1 - EASE_OUT(alpha)) * 10;

    expect(first.drawn).toHaveLength(1);
    expect(first.drawn[0].x0).toBeCloseTo(at.x + 4 + 6 + (300 / ray) * slide, 6);
    expect(first.drawn[0].y0).toBeCloseTo(at.y - 7 + (100 / ray) * slide, 6);

    const settled = settle(labels, { anchors: { a: ANCHOR } });

    expect(settled?.drawn[0].x0).toBeCloseTo(at.x + 10, 1);
    expect(settled?.settling).toBe(false);
  });

  it("takes the parallax and the entry slide from the offset frame centre", () => {
    const labels = store();
    const offset = { offsetX: 200 };
    const first = step(labels, {
      anchors: { a: ANCHOR },
      selection: { candidates: [candidate("a")] },
      paint: offset,
    });
    const at = { x: ANCHOR.x + (ANCHOR.x - 800) * 0.035, y: ANCHOR.y + (ANCHOR.y - 400) * 0.035 };
    const alpha = 1 - Math.exp(-FRAME_MS / 260);
    const ray = Math.hypot(100, 100);
    const slide = (1 - EASE_OUT(alpha)) * 10;

    expect(first.drawn[0].x0).toBeCloseTo(at.x + 4 + 6 + (100 / ray) * slide, 6);
    expect(first.drawn[0].y0).toBeCloseTo(at.y - 7 + (100 / ray) * slide, 6);

    const rim = { x: 1000, y: 400, r: 4 };
    const centred = settle(store(), {
      anchors: { a: rim },
      selection: { candidates: [candidate("a")] },
    });
    const shifted = settle(store(), {
      anchors: { a: rim },
      selection: { candidates: [candidate("a")] },
      paint: offset,
    });

    expect(centred?.drawn[0].alpha).toBeLessThan(0.5);
    expect(shifted?.drawn[0].alpha).toBeCloseTo(1, 2);
  });

  it("fades by elapsed time, independent of the frame cadence", () => {
    const fine = store();
    const coarse = store();
    const selection = { candidates: [candidate("a")] };

    step(fine, { anchors: { a: ANCHOR }, selection, paint: { dtMs: 0 } });
    step(coarse, { anchors: { a: ANCHOR }, selection, paint: { dtMs: 0 } });

    const fineRun = Array.from({ length: 10 }, () =>
      step(fine, { anchors: { a: ANCHOR }, paint: { dtMs: 16 } }),
    ).at(-1);
    const coarseRun = step(coarse, { anchors: { a: ANCHOR }, paint: { dtMs: 160 } });

    expect(fineRun?.drawn[0].alpha).toBeCloseTo(coarseRun.drawn[0].alpha, 9);
    expect(fineRun?.drawn[0].x0).toBeCloseTo(coarseRun.drawn[0].x0, 9);
    expect(coarseRun.settling).toBe(true);
  });

  it("keeps the same labels, sides and alphas whether it re-selects every frame or once", () => {
    const anchors = {
      a: ANCHOR,
      b: { x: 905, y: 505, r: 4 },
      c: { x: 700, y: 420, r: 4 },
      d: { x: 960, y: 460, r: 6 },
    };
    const selection = {
      candidates: [candidate("a"), candidate("b", { rank: 2 }), candidate("c"), candidate("d")],
    };
    const everyFrame = store();
    const once = store();

    step(once, { anchors, selection });

    const eager = Array.from({ length: 40 }, () => step(everyFrame, { anchors, selection })).at(-1);
    const lazy = Array.from({ length: 39 }, () => step(once, { anchors })).at(-1);

    expect(lazy?.drawn.length).toBeGreaterThan(1);
    expect(eager?.drawn).toEqual(lazy?.drawn);
  });

  it("skips candidates outside the centre focus and fades the rest towards the rim", () => {
    const labels = store();
    const corner = { x: 1150, y: 780, r: 4 };
    const settled = settle(labels, {
      anchors: { a: ANCHOR, corner },
      selection: { candidates: [candidate("a"), candidate("corner")] },
    });
    const at = projected(ANCHOR);
    const distance = Math.hypot((at.x - 600) / 600, (at.y - 400) / 400);
    const t = (distance - 0.42) / 0.48;

    expect(settled?.drawn.map(({ text }) => text)).toEqual(["Label a"]);
    expect(settled?.drawn[0].alpha).toBeCloseTo(1 - t * t * (3 - 2 * t), 3);
  });

  it("scores by rank plus a distance penalty when two new labels share a cell", () => {
    const viewport = { width: 600, height: 800 };
    const near = { x: 300 + 85 / 1.035, y: 400, r: 3 };
    const far = { x: 300 + 195 / 1.035, y: 400, r: 3 };
    const settled = settle(store(), {
      anchors: { near, far },
      selection: {
        candidates: [
          candidate("far", { rank: 1, text: "Far" }),
          candidate("near", { rank: 2, text: "Near" }),
        ],
      },
      paint: { viewport },
    });

    expect(settled?.drawn.map(({ text }) => text)).toEqual(["Near"]);
  });
});

describe("cells, padding, guard and edges", () => {
  const sameCell = { a: { x: 620, y: 400, r: 3 }, b: { x: 720, y: 410, r: 3 } };

  it("lets one new label claim a 190 by 54 cell, except peak labels", () => {
    const cells = settle(store(), {
      anchors: sameCell,
      selection: {
        candidates: [candidate("a", { text: "A" }), candidate("b", { text: "B", rank: 0 })],
      },
    });
    const peaks = settle(store(), {
      anchors: sameCell,
      selection: {
        candidates: [
          candidate("a", { text: "A", cell: false }),
          candidate("b", { text: "B", rank: 0, cell: false }),
        ],
      },
    });

    expect(cells?.drawn.map(({ text }) => text)).toEqual(["B"]);
    expect(peaks?.drawn.map(({ text }) => text)).toEqual(expect.arrayContaining(["A", "B"]));
    expect(peaks?.drawn).toHaveLength(2);
  });

  it("keeps a showing label in its cell when a better one arrives", () => {
    const labels = store();

    settle(labels, {
      anchors: sameCell,
      selection: { candidates: [candidate("a", { text: "A" })] },
    });

    const later = settle(labels, {
      anchors: sameCell,
      selection: {
        candidates: [candidate("a", { text: "A" }), candidate("b", { text: "B", rank: 0 })],
      },
    });

    expect(later?.drawn.map(({ text }) => text)).toEqual(["A"]);
  });

  it("pads new labels by 7 px and labels already showing by 1 px", () => {
    const at = projected(ANCHOR);
    const right = { x0: at.x + 10, y0: at.y - 7, x1: at.x + 10 + 7 * CHAR_PX, y1: at.y + 7 };
    const blocker = { x0: right.x1 + 4, y0: right.y0, x1: right.x1 + 40, y1: right.y1 };
    const anchors = { a: ANCHOR };
    const selection = { candidates: [candidate("a")] };
    const kept = store();

    settle(kept, { anchors, selection });

    const stays = settle(kept, { anchors, selection: { ...selection, blockers: [blocker] } });
    const fresh = settle(store(), { anchors, selection: { ...selection, blockers: [blocker] } });

    expect(stays?.drawn[0].x0).toBeCloseTo(right.x0, 1);
    expect(fresh?.drawn[0].x0).toBeCloseTo(at.x - 4 - 6 - 7 * CHAR_PX, 1);
  });

  it("keeps labels inside the guard circle", () => {
    const guard = { cx: 600, cy: 400, r: 120 };
    const anchors = { a: { x: 680, y: 400, r: 3 }, b: { x: 760, y: 400, r: 3 } };
    const settled = settle(store(), {
      anchors,
      selection: { candidates: [candidate("a"), candidate("b")], guard },
    });
    const at = projected(anchors.a);

    expect(settled?.drawn).toHaveLength(1);
    expect(settled?.drawn[0].x0).toBeCloseTo(at.x - 3 - 6 - 7 * CHAR_PX, 1);
  });

  it("tests the 8 px edge margin only for new labels", () => {
    const anchor = { x: 967, y: 400, r: 3 };
    const nearEdge = { x: 1007, y: 400, r: 3 };
    const selection = { candidates: [candidate("a", { text: "x".repeat(30) })] };
    const kept = store();

    settle(kept, { anchors: { a: anchor }, selection });

    const stays = settle(kept, { anchors: { a: nearEdge }, selection });
    const fresh = settle(store(), { anchors: { a: nearEdge }, selection });
    const at = projected(nearEdge);

    expect(at.x + 9 + 30 * CHAR_PX).toBeGreaterThan(VIEWPORT.width - 8);
    expect(stays?.drawn[0].x0).toBeCloseTo(at.x + 9, 1);
    expect(fresh?.drawn[0].x0).toBeCloseTo(at.x - 9 - 30 * CHAR_PX, 1);
  });
});

const blockRight = (anchor: LabelAnchor, width: number) => {
  const at = projected(anchor);

  return { x0: at.x + anchor.r + 6, y0: at.y - 7, x1: at.x + anchor.r + 6 + width, y1: at.y + 7 };
};

const blockLeft = (anchor: LabelAnchor, width: number) => {
  const at = projected(anchor);

  return { x0: at.x - anchor.r - 6 - width, y0: at.y - 7, x1: at.x - anchor.r - 6, y1: at.y + 7 };
};

const sideOf = (label: DrawnLabel, anchor: LabelAnchor) =>
  label.x0 > projected(anchor).x ? "right" : "left";

describe("sides never switch while visible (plan 006)", () => {
  const anchors = { a: ANCHOR };
  const width = 7 * CHAR_PX;

  it("fades a showing label out in place when its side is blocked", () => {
    const labels = store();

    settle(labels, { anchors, selection: { candidates: [candidate("a")] } });

    const drawn = Array.from({ length: 60 }, () =>
      step(labels, {
        anchors,
        selection: { candidates: [candidate("a")], blockers: [blockRight(ANCHOR, width)] },
      }),
    ).flatMap((frame) => frame.drawn);
    const switchedAt = drawn.findIndex((label) => sideOf(label, ANCHOR) === "left");
    const fading = drawn.slice(0, switchedAt);

    expect(fading.length).toBeGreaterThan(5);
    expect(fading.every((label) => sideOf(label, ANCHOR) === "right")).toBe(true);
    expect(
      fading.every((label, index) => index === 0 || label.alpha < fading[index - 1].alpha),
    ).toBe(true);
    expect(fading.at(-1)?.alpha).toBeLessThan(0.05);
    expect(drawn[switchedAt].alpha).toBeLessThan(0.05);
  });

  it("brings a fading label back on its own side with its alpha intact", () => {
    const labels = store();
    const selection = { candidates: [candidate("a")] };

    settle(labels, { anchors, selection });
    step(labels, { anchors, selection: { candidates: [] }, paint: { dtMs: 60 } });

    const blocked = step(labels, {
      anchors,
      selection: { ...selection, blockers: [blockRight(ANCHOR, width)] },
      paint: { dtMs: 0 },
    });
    const back = step(labels, { anchors, selection, paint: { dtMs: 0 } });

    expect(blocked.drawn.every((label) => sideOf(label, ANCHOR) === "right")).toBe(true);
    expect(back.drawn).toHaveLength(1);
    expect(sideOf(back.drawn[0], ANCHOR)).toBe("right");
    expect(back.drawn[0].alpha).toBeCloseTo(blocked.drawn[0].alpha, 9);
  });

  it("prefers the previous side after a full fade and restarts from zero on a new side", () => {
    const left = store();
    const switched = store();
    const leftOnly = { candidates: [candidate("a")], blockers: [blockRight(ANCHOR, width)] };

    for (const labels of [left, switched]) {
      settle(labels, { anchors, selection: leftOnly });
      step(labels, { anchors, selection: { candidates: [] }, paint: { dtMs: 400 } });
    }

    const kept = step(left, {
      anchors,
      selection: { candidates: [candidate("a")] },
      paint: { dtMs: 0 },
    });
    const moved = step(switched, {
      anchors,
      selection: { candidates: [candidate("a")], blockers: [blockLeft(ANCHOR, width)] },
      paint: { dtMs: 0 },
    });

    const restarted = step(switched, { anchors });

    expect(kept.drawn).toHaveLength(1);
    expect(sideOf(kept.drawn[0], ANCHOR)).toBe("left");
    expect(moved.drawn).toHaveLength(0);
    expect(sideOf(restarted.drawn[0], ANCHOR)).toBe("right");
    expect(restarted.drawn[0].alpha).toBeLessThan(0.05);
  });
});

describe("zoom fade", () => {
  const anchors = { a: ANCHOR };
  const selection = { candidates: [candidate("a")] };

  it("multiplies the drawn alpha by the born-zoom fade", () => {
    const labels = store();
    const born = settle(labels, { anchors, selection, paint: { z: 2 } });
    const half = step(labels, { anchors, paint: { z: 2 / Math.exp(0.175) } });

    expect(half.drawn[0].alpha).toBeCloseTo((born?.drawn[0].alpha ?? 0) * 0.5, 3);
  });

  it("drops labels below .35 and spawns none while zooming out fast", () => {
    const labels = store();
    const z = 2 / Math.exp(0.25);

    settle(labels, { anchors, selection, paint: { z: 2 } });

    const fast = settle(labels, { anchors, selection, paint: { z, zoomVelocity: -0.4 } }, 40);
    const slow = settle(store(), { anchors, selection, paint: { z, zoomVelocity: -0.3 } });

    expect(fast?.drawn).toHaveLength(0);
    expect(slow?.drawn).toHaveLength(1);
  });

  it("keeps labels that are still showing during a fast zoom out", () => {
    const labels = store();

    settle(labels, { anchors, selection, paint: { z: 2 } });

    const kept = settle(
      labels,
      { anchors, selection, paint: { z: 2 / Math.exp(0.1), zoomVelocity: -2 } },
      20,
    );

    expect(kept?.drawn).toHaveLength(1);
  });
});

describe("anchors and dimming", () => {
  it("re-measures a label when its anchor text changes", () => {
    const labels = store();
    const blocker = blockRight(ANCHOR, 200);
    const selection = { candidates: [candidate("a", { text: "Atlas +2" })], blockers: [blocker] };
    const before = settle(labels, { anchors: { a: { ...ANCHOR, text: "Atlas +2" } }, selection });
    const after = step(labels, { anchors: { a: { ...ANCHOR, text: "Atlas +12" } } });

    expect(after.drawn[0].text).toBe("Atlas +12");
    expect(after.drawn[0].x0).toBeCloseTo((before?.drawn[0].x0 ?? 0) - CHAR_PX, 6);
  });

  it("follows node labels through the drawn nodes without registering them", () => {
    const drawn = new Map<number, LabelAnchor>([[42, ANCHOR]]);
    const labels = createLabelStore({
      depth: true,
      fadeInMs: 260,
      fadeOutMs: 120,
      sprites: SPRITES,
      nodeAnchor: (index) => drawn.get(index),
    });
    const selection = { candidates: [candidate("n42"), candidate("n7")] };
    const shown = settle(labels, { anchors: {}, selection });

    drawn.set(42, { ...ANCHOR, x: ANCHOR.x - 30 });

    const moved = step(labels, { anchors: {} });

    expect(shown?.drawn.map(({ text }) => text)).toEqual(["Label n42"]);
    expect(moved.drawn[0].x0).toBeCloseTo((shown?.drawn[0].x0 ?? 0) - 30 * 1.035, 6);
  });

  it("keeps the heaviest anchor registered under one key", () => {
    const labels = store();
    const recording = recordingContext();
    const paint = paintOf(recording.ctx);

    labels.beginFrame();
    labels.anchor("a", { ...ANCHOR, weight: 0.4 });
    labels.anchor("a", { x: 700, y: 400, r: 4, weight: 0.9 });
    labels.anchor("a", { ...ANCHOR, weight: 0.5 });
    labels.select(paint, { candidates: [candidate("a")], blockers: [], guard: null });
    labels.update(paint);
    labels.draw(paint, () => 1);

    expect(Number(recording.callsOf("drawImage")[0].args[1]) + PAD_PX).toBeGreaterThan(700);
    expect(Number(recording.callsOf("drawImage")[0].args[1]) + PAD_PX).toBeLessThan(730);
  });

  it("dims focused, linked, other node and peak labels by the focus amount", () => {
    const shown = FOCUSED;
    const [linked] = linkedTo(shown);
    const unrelated = OTHERS.find((node) => node !== shown && !linkedTo(shown).includes(node));
    const dim = focusLabelDim(SCENE, { shown, amount: 0.5, keep: null, sinceMs: 0 });

    expect(shown).toBeGreaterThanOrEqual(0);
    expect(unrelated).toBeDefined();
    expect(dim(`n${shown}`)).toBeCloseTo(0.5, 9);
    expect(dim(`n${linked}`)).toBeCloseTo(0.5, 9);
    expect(dim(`n${unrelated}`)).toBeCloseTo(lerp({ from: 1, to: 0.28, t: 0.5 }), 9);
    expect(dim("p0")).toBeCloseTo(lerp({ from: 1, to: 0.4, t: 0.5 }), 9);
    expect(focusLabelDim(SCENE, { shown: null, amount: 0, keep: null, sinceMs: 0 })("p0")).toBe(1);

    const labels = store();
    const anchors = { a: ANCHOR };
    const full = settle(labels, { anchors, selection: { candidates: [candidate("a")] } });
    const dimmed = step(labels, { anchors, dim: () => 0.5 });

    expect(dimmed.drawn[0].alpha).toBeCloseTo((full?.drawn[0].alpha ?? 0) * 0.5, 3);
  });
});

const NAMES = ["Atlas", "Borealis", "Cinder", "Delta review", "Ember", "Fjord", "Granite plan"];

const NODES = Array.from({ length: 160 }, (_, index) => ({
  key: `n${index}`,
  index,
  x: Math.sqrt((index + 0.5) / 160) * Math.cos(index * 2.399_963),
  y: Math.sqrt((index + 0.5) / 160) * Math.sin(index * 2.399_963),
  text: `${NAMES[index % NAMES.length]} ${index}`,
  rank: 1 + (index % 3),
}));

const cameraAt = (frame: number) => {
  const t = frame / 239;

  return {
    x: 0.25 * Math.sin(t * Math.PI * 3),
    y: 0.2 * Math.sin(t * Math.PI * 2 + 1),
    z: 1.6 * Math.exp(Math.log(3) * (0.5 - 0.5 * Math.cos(t * Math.PI * 4))),
  };
};

const anchorsAt = (frame: number) => {
  const camera = cameraAt(frame);
  const scale = FIT * camera.z;
  const r = 2 + 1.5 * Math.min(2.3, camera.z ** 0.42);

  return Object.fromEntries(
    NODES.flatMap((node) => {
      const x = 600 + (node.x + 0.01 * Math.sin(frame / 15 + node.index) - camera.x) * scale;
      const y = 400 + (node.y + 0.01 * Math.cos(frame / 11 + node.index) - camera.y) * scale;
      const inside = x > -40 && y > -40 && x < 1240 && y < 840;

      return inside ? [[node.key, { x, y, r }]] : [];
    }),
  );
};

const VISIBLE_ALPHA = 0.05;

const BY_TEXT = new Map(NODES.map((node) => [node.text, node.key]));

const createClock = () => {
  const state = { zoomVelocity: 0, previousZ: cameraAt(0).z, selectedAt: -1e9, selectedZ: 1 };

  return (frame: number) => {
    const { z } = cameraAt(frame);
    const nowMs = frame * FRAME_MS;
    const due = nowMs - state.selectedAt >= 120 || Math.abs(Math.log(z / state.selectedZ)) > 0.03;

    state.zoomVelocity = lerp({
      from: state.zoomVelocity,
      to: Math.log(z / state.previousZ) / (FRAME_MS / 1000),
      t: 0.35,
    });
    state.previousZ = z;

    if (due) {
      state.selectedAt = nowMs;
      state.selectedZ = z;
    }

    return { z, zoomVelocity: state.zoomVelocity, due };
  };
};

const selectionOf = (anchors: Readonly<Record<string, LabelAnchor>>) => ({
  candidates: NODES.filter(({ key }) => key in anchors).map(({ key, text, rank }) =>
    candidate(key, { text, rank }),
  ),
  blockers: Object.values(anchors)
    .filter(({ r }) => r > 4.5)
    .map(({ x, y, r }) => ({ x0: x - r, y0: y - r, x1: x + r, y1: y + r })),
});

interface SeenLabel {
  readonly key: string;
  readonly frame: number;
  readonly side: string;
  readonly label: DrawnLabel;
  readonly anchor: LabelAnchor;
}

const sideAround = (label: DrawnLabel, anchor: LabelAnchor) =>
  label.x0 + (label.text.length * CHAR_PX) / 2 > projected(anchor).x ? "right" : "left";

const visibleInBoth = (next: SeenLabel, prev: SeenLabel) =>
  prev.frame === next.frame - 1 &&
  prev.label.alpha > VISIBLE_ALPHA &&
  next.label.alpha > VISIBLE_ALPHA;

const relativeJump = (next: SeenLabel, prev: SeenLabel) =>
  Math.hypot(
    next.label.x0 - prev.label.x0 - (next.anchor.x - prev.anchor.x),
    next.label.y0 - prev.label.y0 - (next.anchor.y - prev.anchor.y),
  );

const createTally = () => ({
  switches: 0,
  jumps: 0,
  left: 0,
  busy: 0,
  shown: new Set<string>(),
  seen: new Map<string, SeenLabel>(),
});

type Tally = ReturnType<typeof createTally>;

const observeLabel = (tally: Tally, next: SeenLabel) => {
  const prev = tally.seen.get(next.key);

  tally.shown.add(next.key);
  tally.seen.set(next.key, next);

  if (next.side === "left") tally.left += 1;
  if (prev === undefined || !visibleInBoth(next, prev)) return;
  if (next.side !== prev.side) tally.switches += 1;
  if (relativeJump(next, prev) > 12) tally.jumps += 1;
};

const runScript = () => {
  const labels = store();
  const clock = createClock();
  const tally = createTally();

  for (const frame of Array.from({ length: 240 }, (_, index) => index)) {
    const { z, zoomVelocity, due } = clock(frame);
    const anchors = anchorsAt(frame);
    const { drawn } = step(labels, {
      anchors,
      paint: { z, zoomVelocity },
      selection: due ? selectionOf(anchors) : undefined,
    });

    if (drawn.filter(({ alpha }) => alpha > VISIBLE_ALPHA).length >= 3) tally.busy += 1;

    for (const label of drawn) {
      const key = BY_TEXT.get(label.text) ?? "";
      const anchor = anchors[key];

      observeLabel(tally, { key, frame, side: sideAround(label, anchor), label, anchor });
    }
  }

  return tally;
};

describe("plan 006 acceptance", () => {
  it("has no visible side switches and no relative jumps over 12 px across 240 frames", () => {
    const tally = runScript();

    expect(tally.switches).toBe(0);
    expect(tally.jumps).toBe(0);
    expect(tally.shown.size).toBeGreaterThan(30);
    expect(tally.left).toBeGreaterThan(0);
    expect(tally.busy).toBeGreaterThan(200);
  });
});

const LINKED = [...linkedTo(FOCUSED)].sort(
  (left, right) =>
    SCENE.band[left] - SCENE.band[right] || SCENE.salience[right] - SCENE.salience[left],
);

const FOCUS_NODE = { index: FOCUSED, x: 600, y: 400, r: 5 };

const ringOf = (count: number) =>
  LINKED.slice(0, count).map((index, k) => ({
    index,
    x: 600 + 260 * Math.cos((k * 2 * Math.PI) / count),
    y: 400 + 260 * Math.sin((k * 2 * Math.PI) / count) * 0.9,
    r: 4,
  }));

const focusRun = (
  focus: Partial<MapFocusFrame>,
  visible = [FOCUS_NODE, ...ringOf(LINKED.length)],
) => {
  const recording = recordingContext();
  const paint = paintOf(recording.ctx, {
    focus: { shown: FOCUSED, amount: 1, keep: null, sinceMs: 0, ...focus },
  });
  const settling = drawFocusLinks(paint, { visible, sprites: SPRITES });

  drawFocusRing(paint, { visible, sprites: SPRITES });

  return { settling, recording };
};

describe("focus pass", () => {
  it("grows the first link 40 ms ahead of the next, from the focused node's edge", () => {
    const { settling, recording } = focusRun({ sinceMs: 40 });
    const [first] = ringOf(LINKED.length);
    const length = Math.hypot(first.x - 600, first.y - 400);
    const [start] = recording.callsOf("moveTo");

    expect(FOCUSED).toBeGreaterThanOrEqual(0);
    expect(settling).toBe(true);
    expect(recording.callsOf("quadraticCurveTo")).toHaveLength(1);
    expect(Number(start.args[0])).toBeCloseTo(600 + ((first.x - 600) / length) * 8, 6);
    expect(Number(start.args[1])).toBeCloseTo(400 + ((first.y - 400) / length) * 8, 6);
  });

  it("lands a ring and a name on every visible neighbour, then settles", () => {
    const all = focusRun({ sinceMs: 5000 });
    const hidden = focusRun({ sinceMs: 5000 }, [FOCUS_NODE, ...ringOf(LINKED.length).slice(1)]);
    const names = all.recording
      .callsOf("drawImage")
      .map(({ args }) => (args[0] as SpriteImage).text);

    expect(all.settling).toBe(false);
    expect(all.recording.callsOf("quadraticCurveTo")).toHaveLength(LINKED.length);
    expect(names).toEqual([...LINKED.map((node) => SCENE.names[node]), SCENE.names[FOCUSED]]);
    expect(hidden.recording.callsOf("quadraticCurveTo")).toHaveLength(LINKED.length - 1);
  });

  it("puts a neighbour's name on its left when the right side is off screen", () => {
    const edge = { index: LINKED[0], x: 1180, y: 300, r: 4 };
    const { recording } = focusRun({ sinceMs: 5000 }, [FOCUS_NODE, edge]);
    const [name] = recording.callsOf("drawImage");
    const width = SCENE.names[LINKED[0]].length * CHAR_PX;

    expect(Number(name.args[1])).toBeCloseTo(1180 - 4 - 8 - width - PAD_PX, 6);
  });

  it("opens the focus ring as the focus eases in and names the focused node", () => {
    const { recording } = focusRun({ sinceMs: 5000, amount: 0.5 }, [FOCUS_NODE]);
    const ring = recording.callsOf("arc").at(-1);
    const name = recording.callsOf("drawImage").at(-1);

    expect(ring?.args.slice(0, 3)).toEqual([600, 400, 5 + 6 + 4]);
    expect(ring?.state.globalAlpha).toBe(0.5);
    expect(name?.args.slice(1, 3)).toEqual([600 + 15 + 8 - PAD_PX, 400 - 8 - PAD_PX]);
  });

  it("draws nothing without a shown focus", () => {
    const { settling, recording } = focusRun({ shown: null });
    const faint = focusRun({ amount: 0.005 });

    expect(settling).toBe(false);
    expect(recording.calls).toHaveLength(0);
    expect(faint.recording.calls).toHaveLength(0);
  });
});
