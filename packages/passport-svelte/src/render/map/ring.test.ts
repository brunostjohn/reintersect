import type { MapFrame, MapLook } from "#render/frame.ts";
import type { PassportScene } from "#types.ts";
import type { MapPaint } from "./types";
import { m } from "@reintersect/copy/messages";
import { describe, expect, it } from "vitest";
import {
  makePassportFixture,
  makePublicPassportFixture,
  PASSPORT_FIXTURES,
} from "#fixtures/passportFixtures.ts";
import { formatMonthYear } from "#model/format.ts";
import { arrival, REDUCED_INTRO_MS } from "#model/intro.ts";
import { toScene } from "#model/scene.ts";
import { recordingContext } from "#render/recordingContext.ts";
import { mapMono, PASSPORT_THEMES } from "#render/theme.ts";
import { passportVoice } from "#voice.ts";
import { drawHud, hudProgress } from "./hud";
import { restingLook } from "./look";
import { drawRing, RING_RADIUS, ringCounts, ringOnScreen, settledCounts } from "./ring";
import { drawRingLabels } from "./ringLabels";

const VIEWPORT = { width: 1440, height: 900 };

const FIT = 300;

const SCENE = toScene(makePassportFixture(PASSPORT_FIXTURES.typical));

const PUBLIC_SCENE = toScene(makePublicPassportFixture(PASSPORT_FIXTURES.typical, false));

const APP_VOICE = passportVoice("app", "");

const PUBLIC_VOICE = passportVoice("public", "Mira");

const THEME = PASSPORT_THEMES.dark;

const INSET = 0.012;

interface PaintSetup {
  readonly scene?: PassportScene;
  readonly frame?: Partial<MapFrame>;
  readonly viewport?: MapPaint["viewport"];
  readonly look?: Partial<MapLook>;
}

const paintOf = ({
  scene = SCENE,
  frame = {},
  viewport = VIEWPORT,
  look = {},
}: PaintSetup = {}) => {
  const recording = recordingContext();
  const view = frame.view ?? { x: 0, y: 0, z: 1 };
  const scale = FIT * view.z;
  const cx = viewport.width / 2 + (look.offsetX ?? 0);
  const cy = viewport.height / 2 + (look.offsetY ?? 0);
  const paint: MapPaint = {
    ctx: recording.ctx,
    scene,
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
      look: { ...restingLook(scene.world.territories.length), ...look },
      ...frame,
    },
    viewport,
    dpr: 2,
    backingDpr: 2,
    scale,
    faceR: 40,
    reducedMotion: false,
    cx,
    cy,
    sx: (x) => cx + (x - view.x) * scale,
    sy: (y) => cy + (y - view.y) * scale,
    textWidth: (text) => text.length * 6,
    createSurface: () => null,
  };

  return { paint, recording };
};

const anchorShift = (direction: number) => {
  if (direction > 0.25) return 0;
  if (direction < -0.25) return 1;

  return 0.5;
};

const arcStrokes = (recording: ReturnType<typeof recordingContext>) =>
  recording.calls.flatMap((call, at) => {
    if (call.method !== "arc") return [];

    const stroke = recording.calls.slice(at).find((next) => next.method === "stroke");

    return stroke === undefined ? [] : [{ args: call.args.map(Number), state: stroke.state }];
  });

describe("ringOnScreen", () => {
  it("keeps the ring while any of its arcs can reach the viewport", () => {
    expect(ringOnScreen(paintOf().paint)).toBe(true);
    expect(ringOnScreen(paintOf({ frame: { view: { x: 0, y: 0, z: 2 } } }).paint)).toBe(true);
    expect(ringOnScreen(paintOf({ frame: { view: { x: 1.08, y: 0, z: 6 } } }).paint)).toBe(true);
  });

  it("drops the ring once you zoom inside it or pan away from it", () => {
    expect(ringOnScreen(paintOf({ frame: { view: { x: 0, y: 0, z: 6 } } }).paint)).toBe(false);
    expect(ringOnScreen(paintOf({ frame: { view: { x: 0.4, y: 0.1, z: 8 } } }).paint)).toBe(false);
    expect(ringOnScreen(paintOf({ frame: { view: { x: 9, y: 0, z: 4 } } }).paint)).toBe(false);
  });
});

describe("ringCounts", () => {
  it("counts nothing before anything lands", () => {
    expect([...ringCounts(SCENE, 0)].every((count) => count === 0)).toBe(true);
  });

  it("matches the settled counts once the entry is over", () => {
    expect([...ringCounts(SCENE, REDUCED_INTRO_MS)]).toEqual(settledCounts(SCENE.world));
  });

  it("adds each landing node's arrival to its territory", () => {
    const { world } = SCENE;
    const introMs = world.landAtMs[world.mine[Math.floor(world.mine.length / 2)]] + 400;
    const expected = world.territories.map((territory) =>
      [...world.mine]
        .filter((index) => SCENE.territory[index] === territory.id)
        .reduce((total, index) => total + arrival(world.landAtMs[index], introMs), 0),
    );

    [...ringCounts(SCENE, introMs)].forEach((count, slot) => {
      expect(count).toBeCloseTo(expected[slot], 4);
    });
    expect(expected.some((count, slot) => count > 0 && count < world.territories[slot].mine)).toBe(
      true,
    );
  });
});

describe("drawRing", () => {
  it("sweeps the hairline and keeps the violet arcs whole", () => {
    const { paint, recording } = paintOf();
    const counts = settledCounts(SCENE.world);

    drawRing(paint, { counts, alpha: 1, sweep: 0.5 });

    const strokes = arcStrokes(recording);
    const hairlines = strokes.filter(({ state }) => state.strokeStyle === THEME.hairline);
    const violets = strokes.filter(({ state }) => state.strokeStyle === THEME.yours);

    expect(hairlines).toHaveLength(SCENE.world.territories.length);
    SCENE.world.territories.forEach((territory, slot) => {
      const from = territory.start + INSET;
      const to = territory.end - INSET;

      expect(hairlines[slot].args[3]).toBeCloseTo(from, 6);
      expect(hairlines[slot].args[4]).toBeCloseTo(from + (to - from) * 0.5, 6);
    });
    expect(violets.every(({ args }) => args[4] > args[3])).toBe(true);
    expect(violets).toHaveLength(counts.filter((count) => count > 0).length);
  });

  it("scales the violet width by live share and zoom and caps the hairline at 3x", () => {
    const { paint, recording } = paintOf({ frame: { view: { x: 0, y: 0, z: 4 } } });
    const counts = Float32Array.from(SCENE.world.territories, (_, slot) => (slot === 0 ? 0 : 1));

    drawRing(paint, { counts, alpha: 0.5, sweep: 1 });

    const strokes = arcStrokes(recording);
    const hairlines = strokes.filter(({ state }) => state.strokeStyle === THEME.hairline);
    const violets = strokes.filter(({ state }) => state.strokeStyle === THEME.yours);

    expect(hairlines.every(({ state }) => state.lineWidth === 4.5)).toBe(true);
    expect(violets).toHaveLength(SCENE.world.territories.length - 1);
    expect(violets[0].state.lineWidth).toBeCloseTo((2 + 26 / SCENE.world.maxMine) * 4, 5);
    expect(violets[0].args[2]).toBeCloseTo(RING_RADIUS * FIT * 4, 5);
    expect(strokes.every(({ state }) => state.globalAlpha === 0.5)).toBe(true);
  });

  it("fades each territory's hairline and arc by its emphasis", () => {
    const ringEmphasis = Float32Array.from(SCENE.world.territories, (_, slot) =>
      slot === 0 ? 1 : 0.25,
    );
    const { paint, recording } = paintOf({ look: { ringEmphasis } });

    drawRing(paint, { counts: settledCounts(SCENE.world), alpha: 0.8, sweep: 1 });

    const strokes = arcStrokes(recording);
    const startOf = (slot: number) => SCENE.world.territories[slot].start + INSET;

    for (const { args, state } of strokes) {
      const slot = SCENE.world.territories.findIndex(
        (_, at) => Math.abs(startOf(at) - args[3]) < 1e-6,
      );

      expect(state.globalAlpha).toBeCloseTo(0.8 * ringEmphasis[slot], 6);
    }
    expect(strokes.some(({ state }) => state.globalAlpha === 0.8)).toBe(true);
  });

  it("draws nothing once faded out", () => {
    const { paint, recording } = paintOf();

    drawRing(paint, { counts: settledCounts(SCENE.world), alpha: 0.005, sweep: 1 });

    expect(recording.calls).toHaveLength(0);
  });
});

describe("drawRingLabels", () => {
  it("places each label on the side its direction picks", () => {
    const { paint } = paintOf();
    const hits = drawRingLabels(paint, {
      alpha: 1,
      counts: settledCounts(SCENE.world),
      countLine: APP_VOICE.countLine,
    });

    const sides = new Set(SCENE.world.territories.map(({ mid }) => anchorShift(Math.cos(mid))));

    expect(sides.size).toBeGreaterThan(1);
    SCENE.world.territories.forEach((territory, slot) => {
      const { x0, x1, y0, y1 } = hits[slot];
      const share = territory.mine / SCENE.world.maxMine;
      const reach = RING_RADIUS * FIT + (2 + 26 * share) / 2 + 12;

      expect(hits[slot].territory).toBe(territory.id);
      expect(y1 - y0).toBe(32);
      expect(x0 + (x1 - x0) * anchorShift(Math.cos(territory.mid))).toBeCloseTo(
        VIEWPORT.width / 2 + Math.cos(territory.mid) * reach,
        5,
      );
      expect(y0 + (y1 - y0) * anchorShift(Math.sin(territory.mid))).toBeCloseTo(
        VIEWPORT.height / 2 + Math.sin(territory.mid) * reach,
        5,
      );
    });
  });

  it("skips labels that would collide on a narrow viewport", () => {
    const { paint } = paintOf({ viewport: { width: 390, height: 700 }, frame: { fit: 109 } });
    const hits = drawRingLabels(
      { ...paint, scale: 109 },
      { alpha: 1, counts: settledCounts(SCENE.world), countLine: APP_VOICE.countLine },
    );
    const overlapping = hits.some((a, i) =>
      hits.some((b, j) => i !== j && a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0),
    );

    expect(hits.length).toBeGreaterThan(0);
    expect(hits.length).toBeLessThan(SCENE.world.territories.length);
    expect(overlapping).toBe(false);
  });

  it("clamps labels inside the viewport edges", () => {
    const { paint } = paintOf({ frame: { view: { x: 0.9, y: 0, z: 1.1 } } });
    const hits = drawRingLabels(paint, {
      alpha: 1,
      counts: settledCounts(SCENE.world),
      countLine: APP_VOICE.countLine,
    });

    expect(hits.every(({ x0 }) => x0 >= 10)).toBe(true);
    expect(hits.every(({ x1 }) => x1 <= VIEWPORT.width - 10 + 1e-6)).toBe(true);
    expect(hits.some(({ x0 }) => x0 === 10)).toBe(true);
  });

  it("writes the live count or not yet, uppercased", () => {
    const territories = SCENE.world.territories.map((territory, slot) =>
      slot === 0 ? { ...territory, mine: 0 } : territory,
    );
    const scene = { ...SCENE, world: { ...SCENE.world, territories } };
    const { paint, recording } = paintOf({ scene });
    const counts = settledCounts(scene.world).map((count) => count * 0.5);

    drawRingLabels(paint, { alpha: 0.7, counts, countLine: APP_VOICE.countLine });

    const lines = recording
      .callsOf("fillText")
      .filter((call) => call.state.font === mapMono(500, 10));
    const [first, second] = territories;

    expect(lines).toHaveLength(territories.length);
    expect(lines[0].args[0]).toBe(
      m.passport_map_not_yet({ total: first.total }).toLocaleUpperCase(),
    );
    expect(lines[1].args[0]).toBe(
      m
        .passport_map_yours_count({ count: Math.round(second.mine * 0.5), total: second.total })
        .toLocaleUpperCase(),
    );
    for (const line of lines) {
      expect(line.state).toMatchObject({ letterSpacing: "0.06em", globalAlpha: 0.7 });
    }
  });

  it("fades each label by its territory's emphasis and the look's ring label alpha", () => {
    const ringEmphasis = Float32Array.from(SCENE.world.territories, (_, slot) =>
      slot === 0 ? 1 : 0.5,
    );
    const { paint, recording } = paintOf({ look: { ringEmphasis, ringLabelAlpha: 0.4 } });
    const hits = drawRingLabels(paint, {
      alpha: 0.9,
      counts: settledCounts(SCENE.world),
      countLine: APP_VOICE.countLine,
    });
    const names = recording
      .callsOf("fillText")
      .filter((call) => call.state.font !== mapMono(500, 10));

    expect(hits).toHaveLength(SCENE.world.territories.length);
    names.forEach((call, slot) => {
      expect(call.state.globalAlpha).toBeCloseTo(0.9 * ringEmphasis[slot] * 0.4, 6);
    });
  });

  it("keeps placing labels for hits while the look hides them", () => {
    const { paint, recording } = paintOf({ look: { ringLabelAlpha: 0 } });
    const hits = drawRingLabels(paint, {
      alpha: 1,
      counts: settledCounts(SCENE.world),
      countLine: APP_VOICE.countLine,
    });

    expect(hits).toHaveLength(SCENE.world.territories.length);
    expect(recording.callsOf("fillText").every(({ state }) => state.globalAlpha === 0)).toBe(true);
  });

  it("anchors the ring and its labels on the offset frame centre", () => {
    const { paint } = paintOf({ look: { offsetX: -200, offsetY: 40 } });
    const hits = drawRingLabels(paint, {
      alpha: 1,
      counts: settledCounts(SCENE.world),
      countLine: APP_VOICE.countLine,
    });
    const [territory] = SCENE.world.territories;
    const reach = RING_RADIUS * FIT + (2 + (26 * territory.mine) / SCENE.world.maxMine) / 2 + 12;

    expect(hits[0].y0 + 32 * anchorShift(Math.sin(territory.mid))).toBeCloseTo(
      VIEWPORT.height / 2 + 40 + Math.sin(territory.mid) * reach,
      5,
    );
  });

  it("draws only the count line in a one-line box for unnamed territories", () => {
    const { paint, recording } = paintOf({ scene: PUBLIC_SCENE });
    const hits = drawRingLabels(paint, {
      alpha: 1,
      counts: settledCounts(PUBLIC_SCENE.world),
      countLine: PUBLIC_VOICE.countLine,
    });
    const texts = recording.callsOf("fillText");

    expect(PUBLIC_SCENE.territories.every(({ name }) => name === "")).toBe(true);
    expect(hits).toHaveLength(PUBLIC_SCENE.world.territories.length);
    expect(texts).toHaveLength(hits.length);
    hits.forEach((hit, index) => {
      const [line, x, y] = texts[index].args;

      expect(hit.y1 - hit.y0).toBe(14);
      expect(hit.x1 - hit.x0).toBeCloseTo(String(line).length * 6.6, 6);
      expect([x, y]).toEqual([hit.x0, hit.y0]);
      expect(texts[index].state.font).toBe(mapMono(500, 10));
    });
  });

  it("culls unnamed labels against their one-line boxes on a narrow viewport", () => {
    const narrow = (scene: PassportScene) => {
      const { paint } = paintOf({
        scene,
        viewport: { width: 390, height: 700 },
        frame: { fit: 109 },
      });

      return drawRingLabels(
        { ...paint, scale: 109 },
        { alpha: 1, counts: settledCounts(scene.world), countLine: PUBLIC_VOICE.countLine },
      );
    };
    const named = narrow({
      ...PUBLIC_SCENE,
      territories: PUBLIC_SCENE.territories.map((territory) => ({
        ...territory,
        name: "Territory",
      })),
    });
    const unnamed = narrow(PUBLIC_SCENE);
    const overlapping = unnamed.some((a, i) =>
      unnamed.some((b, j) => i !== j && a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0),
    );

    expect(overlapping).toBe(false);
    expect(unnamed.every(({ y0, y1 }) => y1 - y0 === 14)).toBe(true);
    expect(unnamed.length).toBeGreaterThan(named.length);
  });

  it("names the sharer in public and keeps not yet for territories with none", () => {
    const territories = PUBLIC_SCENE.world.territories.map((territory, slot) =>
      slot === 0 ? { ...territory, mine: 0 } : territory,
    );
    const scene = { ...PUBLIC_SCENE, world: { ...PUBLIC_SCENE.world, territories } };
    const { paint, recording } = paintOf({ scene });

    drawRingLabels(paint, {
      alpha: 1,
      counts: settledCounts(scene.world),
      countLine: PUBLIC_VOICE.countLine,
    });

    const [first, second] = recording.callsOf("fillText").map(({ args }) => args[0]);

    expect(first).toBe(m.passport_map_not_yet({ total: territories[0].total }).toLocaleUpperCase());
    expect(second).toBe(
      m
        .passport_public_count({
          count: territories[1].mine,
          total: territories[1].total,
          name: "Mira",
        })
        .toLocaleUpperCase(),
    );
    expect(String(second)).not.toMatch(/YOU/);
  });

  it("shortens a count to its numbers where the spelled-out line would not fit", () => {
    const { paint, recording } = paintOf({
      viewport: { width: 390, height: 700 },
      frame: { fit: 109 },
    });

    drawRingLabels(
      { ...paint, scale: 109 },
      { alpha: 1, counts: settledCounts(SCENE.world), countLine: APP_VOICE.countLine },
    );

    const lines = recording.callsOf("fillText").map(({ args }) => args[0]);
    const shortened = SCENE.world.territories.map(({ mine, total }) =>
      m.passport_map_count_short({ count: mine, total }).toLocaleUpperCase(),
    );

    expect(lines.some((line) => shortened.includes(String(line)))).toBe(true);
  });

  it("returns no hits once faded out", () => {
    const { paint, recording } = paintOf();

    expect(
      drawRingLabels(paint, {
        alpha: 0,
        counts: settledCounts(SCENE.world),
        countLine: APP_VOICE.countLine,
      }),
    ).toEqual([]);
    expect(recording.calls).toHaveLength(0);
  });
});

describe("drawHud", () => {
  it("tracks the landed count and the latest month", () => {
    const { mine } = SCENE.world;

    expect(hudProgress(SCENE, 0)).toEqual({
      doneCount: 0,
      lastDayMs: SCENE.firstSeenMs[mine[0]],
    });
    expect(hudProgress(SCENE, REDUCED_INTRO_MS)).toEqual({
      doneCount: mine.length,
      lastDayMs: SCENE.firstSeenMs[mine[mine.length - 1]],
    });
  });

  it("draws the month and the yours count uppercased in mono", () => {
    const { paint, recording } = paintOf();
    const lastDayMs = SCENE.firstSeenMs[SCENE.world.mine[0]];

    drawHud(paint, { alpha: 0.8, doneCount: 3, lastDayMs, countLine: APP_VOICE.countLine });

    const [month, yours] = recording.callsOf("fillText");

    expect(month.args).toEqual([formatMonthYear(lastDayMs).toLocaleUpperCase(), 20, 900 - 38]);
    expect(month.state.fillStyle).toBe(THEME.secondary);
    expect(yours.args).toEqual([
      m.passport_map_yours_count({ count: 3, total: SCENE.count - 1 }).toLocaleUpperCase(),
      20,
      900 - 20,
    ]);
    expect(yours.state.fillStyle).toBe(THEME.yoursText);
    expect(yours.state.globalAlpha).toBe(0.8);
    expect(yours.state).toMatchObject({ font: mapMono(500, 11), letterSpacing: "0.08em" });
  });

  it("draws the public count with the sharer's name instead of yours", () => {
    const { paint, recording } = paintOf();

    drawHud(paint, { alpha: 1, doneCount: 3, lastDayMs: 0, countLine: PUBLIC_VOICE.countLine });

    expect(recording.callsOf("fillText")[1].args[0]).toBe(
      m
        .passport_public_count({ count: 3, total: SCENE.count - 1, name: "Mira" })
        .toLocaleUpperCase(),
    );
  });

  it("draws nothing while hidden", () => {
    const { paint, recording } = paintOf();

    drawHud(paint, { alpha: 0.01, doneCount: 3, lastDayMs: 0, countLine: APP_VOICE.countLine });

    expect(recording.calls).toHaveLength(0);
  });
});
