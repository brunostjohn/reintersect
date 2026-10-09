import type { Terrain } from "#terrain/types.ts";
import type { PassportScene } from "#types.ts";
import type {
  LabelAnchor,
  LabelBox,
  LabelSelection,
  LabelStore,
  MapPaint,
  MapVisibleNode,
} from "./types";
import { describe, expect, it } from "vitest";
import {
  makePassportFixture,
  makePublicPassportFixture,
  PASSPORT_FIXTURES,
} from "#fixtures/passportFixtures.ts";
import { BAND_CIRCLES, BAND_MINE, BAND_UNEXPLORED } from "#model/constants.ts";
import { ARRIVE_MS, GROW_MS } from "#model/intro.ts";
import { toScene } from "#model/scene.ts";
import { recordingContext } from "#render/recordingContext.ts";
import { mapFont, PASSPORT_THEMES } from "#render/theme.ts";
import { restingLook } from "./look";
import { faceNameBlockers, selectTerrainLabels } from "./terrainLabels";

const SCENE = toScene(makePassportFixture(PASSPORT_FIXTURES.typical));

const PUBLIC_SCENE = toScene(makePublicPassportFixture(PASSPORT_FIXTURES.typical, false));

const THEME = PASSPORT_THEMES.light;

const VIEWPORT = { width: 1200, height: 800 };

const FIT = 288;

const CHAR_PX = 6;

const SETTLED_MS = 1e9;

const firstOfBand = (band: number) =>
  SCENE.world.priority.find((node) => SCENE.band[node] === band) ?? -1;

const MINE_NODE = firstOfBand(BAND_MINE);

const CIRCLE_NODE = firstOfBand(BAND_CIRCLES);

const TERRAIN: Terrain = {
  mine: [],
  rest: [],
  growth: [],
  peaks: [
    { x: 0.2, y: -0.1, value: 1, band: 1, node: MINE_NODE, rank: 0, appearsAtMs: 4120 },
    { x: -0.3, y: 0.2, value: 0.6, band: 2, node: CIRCLE_NODE, rank: 0, appearsAtMs: 900 },
    { x: 3, y: 3, value: 0.5, band: 2, node: CIRCLE_NODE, rank: 1, appearsAtMs: 960 },
  ],
};

interface PaintOptions {
  readonly z: number;
  readonly introMs?: number;
  readonly centre?: number;
  readonly scene?: PassportScene;
}

const paintOf = ({ z, introMs = SETTLED_MS, centre, scene = SCENE }: PaintOptions): MapPaint => {
  const cx = centre === undefined ? 0 : scene.world.x[centre];
  const cy = centre === undefined ? 0 : scene.world.y[centre];

  return {
    ctx: recordingContext().ctx,
    scene,
    theme: THEME,
    dark: false,
    frame: {
      view: { x: cx, y: cy, z },
      fit: FIT,
      nowMs: 0,
      dtMs: 16.7,
      introMs,
      zoomVelocity: 0,
      moved: true,
      focus: { shown: null, amount: 0, keep: null, sinceMs: 0 },
      look: restingLook(SCENE.world.territories.length),
    },
    viewport: VIEWPORT,
    dpr: 2,
    backingDpr: 2,
    scale: FIT * z,
    faceR: 40,
    reducedMotion: false,
    cx: VIEWPORT.width / 2,
    cy: VIEWPORT.height / 2,
    sx: (x) => VIEWPORT.width / 2 + (x - cx) * FIT * z,
    sy: (y) => VIEWPORT.height / 2 + (y - cy) * FIT * z,
    textWidth: (text) => text.length * CHAR_PX,
    createSurface: () => null,
  };
};

const visibleOf = (paint: MapPaint, radius = (_node: number) => 3): MapVisibleNode[] =>
  Array.from(paint.scene.world.priority)
    .reverse()
    .flatMap((index) => {
      const x = paint.sx(paint.scene.world.x[index]);
      const y = paint.sy(paint.scene.world.y[index]);
      const inside = x > -40 && y > -40 && x < VIEWPORT.width + 40 && y < VIEWPORT.height + 40;

      return inside ? [{ index, x, y, r: radius(index) }] : [];
    });

const recordingStore = () => {
  const anchors = new Map<string, LabelAnchor>();
  const selections: LabelSelection[] = [];
  const labels: LabelStore = {
    clear: () => undefined,
    beginFrame: () => anchors.clear(),
    anchor: (key, anchor) => {
      anchors.set(key, anchor);
    },
    select: (_paint, selection) => {
      selections.push(selection);
    },
    update: () => false,
    draw: () => undefined,
  };

  return { labels, anchors, selections };
};

const RING_BOX = { x0: 20, y0: 20, x1: 140, y1: 52 };

const GUARD = { cx: 600, cy: 400, r: 300 };

interface RunOptions extends PaintOptions {
  readonly selecting?: boolean;
  readonly terrain?: Terrain | null;
  readonly radius?: (node: number) => number;
}

const run = ({ selecting = true, terrain = TERRAIN, radius, ...paintOptions }: RunOptions) => {
  const paint = paintOf(paintOptions);
  const store = recordingStore();
  const faceBlockers = faceNameBlockers(paint);

  selectTerrainLabels(paint, {
    store: store.labels,
    terrain,
    visible: visibleOf(paint, radius),
    ringBoxes: [RING_BOX],
    guard: GUARD,
    faceBlockers,
    selecting,
  });

  return { ...store, faceBlockers, selection: store.selections.at(-1) };
};

const keysOf = (selection: LabelSelection | undefined) =>
  selection?.candidates.map(({ key }) => key) ?? [];

describe("terrain label anchors", () => {
  it("registers on-screen peak anchors while z is below 2.6, even between selections", () => {
    const below = run({ z: 2.5, selecting: false });
    const above = run({ z: 2.6 });

    expect([...below.anchors.keys()]).toEqual(["p0", "p1"]);
    expect(below.anchors.get("p0")).toEqual({
      x: 600 + 0.2 * FIT * 2.5,
      y: 400 - 0.1 * FIT * 2.5,
      r: 3,
    });
    expect(below.selections).toHaveLength(0);
    expect(above.anchors.size).toBe(0);
    expect(run({ z: 1.2, terrain: null }).anchors.size).toBe(0);
  });

  it("builds the face and name blockers around you", () => {
    const paint = paintOf({ z: 1 });
    const half = (SCENE.bearer.name.length * CHAR_PX) / 2;

    expect(faceNameBlockers(paint)).toEqual([
      { x0: 556, y0: 356, x1: 644, y1: 444 },
      { x0: 600 - half - 8, y0: 446, x1: 600 + half + 8, y1: 474 },
    ]);
  });
});

describe("terrain label candidates", () => {
  it("switches from peak names to node names at z 2.4", () => {
    const peaks = run({ z: 2.39 });
    const nodes = run({ z: 2.4 });

    expect(keysOf(peaks.selection)).toEqual(["p0", "p1", "p2"]);
    expect(keysOf(nodes.selection).every((key) => key.startsWith("n"))).toBe(true);
    expect(keysOf(nodes.selection).length).toBeGreaterThan(0);
  });

  it("styles peak names by band and keeps them out of the cells", () => {
    const [yours, circles] = run({ z: 1.5 }).selection?.candidates ?? [];

    expect(yours).toEqual({
      key: "p0",
      anchor: "p0",
      text: SCENE.names[MINE_NODE],
      font: mapFont(640, 13),
      color: THEME.fg,
      h: 15,
      rank: 1,
      dot: THEME.yours,
      cell: false,
    });
    expect(circles).toMatchObject({
      font: mapFont(450, 12),
      color: THEME.secondary,
      h: 15,
      rank: 2,
      dot: THEME.grey,
      cell: false,
    });
  });

  it("offers each peak name once the entry reaches it", () => {
    expect(keysOf(run({ z: 1, introMs: 1000 }).selection)).toEqual(["p1", "p2"]);
    expect(keysOf(run({ z: 1, introMs: 4120 }).selection)).toEqual(["p0", "p1", "p2"]);
  });

  it("offers further-out names only once node labels take over above 2.2", () => {
    const centre = firstOfBand(BAND_UNEXPLORED);
    const further = (key: string) => SCENE.band[Number(key.slice(1))] === BAND_UNEXPLORED;

    expect(keysOf(run({ z: 2.3, centre }).selection).some(further)).toBe(false);
    expect(keysOf(run({ z: 2.45, centre }).selection)).toContain(`n${centre}`);
  });

  it("orders node names by world priority and styles them by band", () => {
    const { selection } = run({ z: 3 });
    const order = new Map(Array.from(SCENE.world.priority).map((node, rank) => [node, rank]));
    const ranks = keysOf(selection).map((key) => order.get(Number(key.slice(1))) ?? -1);
    const styleOf = (band: number) => {
      const centre = firstOfBand(band);

      return run({ z: 3, centre }).selection?.candidates.find(({ key }) => key === `n${centre}`);
    };

    expect(ranks.length).toBeGreaterThan(1);
    expect(ranks.every((rank, index) => index === 0 || rank > ranks[index - 1])).toBe(true);
    expect(styleOf(BAND_MINE)).toMatchObject({
      font: mapFont(560, 13),
      color: THEME.fg,
      h: 15,
      rank: 1,
    });
    expect(styleOf(BAND_CIRCLES)).toMatchObject({
      font: mapFont(450, 12),
      color: THEME.secondary,
      h: 14,
      rank: 2,
    });
    expect(styleOf(BAND_UNEXPLORED)).toMatchObject({
      font: mapFont(420, 12),
      color: THEME.secondary,
      h: 14,
      rank: 3,
    });
  });

  it("skips a peak whose node has no name", () => {
    const scene = {
      ...SCENE,
      names: SCENE.names.map((name, node) => (node === MINE_NODE ? "" : name)),
    };

    expect(keysOf(run({ z: 1.5, scene }).selection)).toEqual(["p1", "p2"]);
  });

  it("offers no peak or node names for a scrubbed passport", () => {
    const peaks = run({ z: 1.5, scene: PUBLIC_SCENE });
    const nodes = run({ z: 3, scene: PUBLIC_SCENE });

    expect(visibleOf(paintOf({ z: 3, scene: PUBLIC_SCENE })).length).toBeGreaterThan(0);
    expect(peaks.anchors.size).toBeGreaterThan(0);
    expect(peaks.selection?.candidates).toEqual([]);
    expect(nodes.selection?.candidates).toEqual([]);
  });

  it("labels your nodes only once they have fully arrived", () => {
    const landAt = SCENE.world.landAtMs[MINE_NODE];
    const settledAt = landAt + GROW_MS + ARRIVE_MS;
    const arriving = keysOf(run({ z: 3, introMs: settledAt - 20, centre: MINE_NODE }).selection);
    const arrived = keysOf(run({ z: 3, introMs: settledAt + 20, centre: MINE_NODE }).selection);

    expect(arriving).not.toContain(`n${MINE_NODE}`);
    expect(arrived).toContain(`n${MINE_NODE}`);
  });
});

describe("terrain label blockers", () => {
  const [target] = visibleOf(paintOf({ z: 3 }));
  const large = (node: number) => (node === target.index ? 4.6 : 4.5);

  it("blocks your face and name, and ring labels while they still show", () => {
    const early = run({ z: 1.1, radius: large });
    const late = run({ z: 1.4, radius: large });

    expect(early.selection?.blockers).toEqual([...early.faceBlockers, RING_BOX]);
    expect(late.selection?.blockers).toEqual(late.faceBlockers);
    expect(early.selection?.guard).toEqual(GUARD);
  });

  it("adds boxes for nodes larger than 4.5 px once node names take over", () => {
    const { selection, faceBlockers } = run({ z: 3, radius: large });
    const box: LabelBox = {
      x0: target.x - 4.6,
      y0: target.y - 4.6,
      x1: target.x + 4.6,
      y1: target.y + 4.6,
    };

    expect(selection?.blockers).toEqual([...faceBlockers, box]);
  });
});
