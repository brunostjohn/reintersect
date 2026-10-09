import type { MapFocusFrame, MapFrame } from "#render/frame.ts";
import type { PassportScene, PassportVariant } from "#types.ts";
import { fireEvent, render, screen } from "@testing-library/svelte";
import { Array, Option } from "effect";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
import { focusAnnouncement, focusKeep } from "#map/focusCard.ts";
import { mapFit } from "#map/view.ts";
import { BAND_SELF, PERSON_TYPE_INDEX } from "#model/constants.ts";
import { REDUCED_INTRO_MS } from "#model/intro.ts";
import { toScene } from "#model/scene.ts";
import { restingLook } from "#render/map/look.ts";
import { createMapPainter } from "#render/map/mapPainter.ts";
import { recordingContext } from "#render/recordingContext.ts";
import { passportVoice } from "#voice.ts";
import PassportStageHarness from "./PassportStageHarness.test.svelte";

const STAGE = vi.hoisted(() => ({
  viewport: { width: 800, height: 600 },
  focusIndex: 0,
  scenes: [] as PassportScene[],
}));

vi.mock("#render/fonts.ts", () => ({ waitForPassportFonts: () => Promise.resolve() }));

vi.mock("#render/map/facehashImage.ts", () => ({
  facehashImage: () => Promise.resolve({ image: { kind: "facehash" }, width: 192, height: 192 }),
}));

vi.mock("#render/renderer.ts", () => ({
  NO_MAP_HITS: { nodes: [], territories: [] },
  createPassportRenderer: ({ scene }: { readonly scene: PassportScene }) => {
    STAGE.scenes.push(scene);

    return {
      draw: () => undefined,
      stats: () => ({ frameMs: 0, dpr: 1 }),
      destroy: () => undefined,
      request: () => undefined,
      viewport: () => STAGE.viewport,
      mapHits: () => ({
        nodes: [{ index: STAGE.focusIndex, x: 600, y: 300, r: 6 }],
        territories: [],
      }),
      prepareMap: () => undefined,
      prepareMapNow: () => undefined,
    };
  },
}));

class FakePath2D {
  moveTo() {
    return undefined;
  }

  lineTo() {
    return undefined;
  }
}

class QuietResizeObserver {
  observe() {
    return undefined;
  }

  disconnect() {
    return undefined;
  }
}

vi.stubGlobal("Path2D", FakePath2D);
vi.stubGlobal("ResizeObserver", QuietResizeObserver);

afterAll(() => {
  vi.unstubAllGlobals();
});

const ANIMATION = { cancel: () => undefined, onfinish: null } as unknown as Animation;

const RAW = toScene(makePassportFixture({ ...PASSPORT_FIXTURES.small, photos: false }));

const FOCUS_INDEX = Option.getOrThrow(
  Array.findFirst(
    RAW.world.priority,
    (index) =>
      RAW.band[index] !== BAND_SELF &&
      RAW.type[index] !== PERSON_TYPE_INDEX &&
      RAW.adjacency.offsets[index + 1] > RAW.adjacency.offsets[index],
  ),
);

const PERSON_NAMES = Array.dedupe([
  ...Array.filter(RAW.names, (_, index) => RAW.type[index] === PERSON_TYPE_INDEX),
  ...Array.map(RAW.chapters.people?.people ?? [], ({ name }) => name),
]);

const ENTITY_NAMES = Array.difference(
  Array.dedupe([
    ...Array.filter(RAW.names, (_, index) => RAW.type[index] !== PERSON_TYPE_INDEX),
    ...Array.map(RAW.territories, ({ name }) => name),
  ]),
  PERSON_NAMES,
);

const forbiddenNames = (showPeople: boolean) =>
  Array.filter(
    showPeople ? ENTITY_NAMES : [...ENTITY_NAMES, ...PERSON_NAMES],
    (name) => name.length > 0 && name !== RAW.bearer.name,
  );

const leaks = (texts: readonly string[], names: readonly string[]) =>
  Array.filter(names, (name) => texts.some((text) => text.includes(name)));

const domText = () =>
  Array.flatMap([document.body, ...document.body.querySelectorAll("*")], (element) => [
    element.textContent ?? "",
    ...Array.map([...element.attributes], ({ value }) => value),
  ]);

const stagedScene = () => Option.getOrThrow(Array.last(STAGE.scenes));

const VIEWPORT = { width: 1200, height: 800 };

const FRAME_MS = 16.7;

const SETTLE_FRAMES = 90;

const NO_FOCUS: MapFocusFrame = { shown: null, amount: 0, keep: null, sinceMs: 0 };

const surfaceRecording = () => {
  const recording = recordingContext();
  const ctx = new Proxy(recording.ctx, {
    get: (target, key) =>
      key === "createRadialGradient"
        ? () => ({ addColorStop: () => undefined })
        : Reflect.get(target, key),
  });

  return { ...recording, ctx };
};

const mapFrames = (scene: PassportScene): readonly MapFrame[] => {
  const focus = { shown: FOCUS_INDEX, amount: 1, keep: focusKeep(scene, FOCUS_INDEX), sinceMs: 0 };
  const passes = [
    { z: 1, focus: NO_FOCUS },
    { z: 3, focus: NO_FOCUS },
    { z: 1, focus },
  ];

  return Array.map(
    Array.flatMap(passes, (pass) =>
      Array.makeBy(SETTLE_FRAMES, (step) => ({ ...pass, moved: step === 0 })),
    ),
    ({ z, focus: shown, moved }, step) => ({
      view: { x: 0, y: 0, z },
      fit: mapFit(VIEWPORT),
      nowMs: 1000 + step * FRAME_MS,
      dtMs: FRAME_MS,
      introMs: REDUCED_INTRO_MS,
      zoomVelocity: 0,
      moved,
      focus: shown,
      look: restingLook(scene.world.territories.length),
    }),
  );
};

const paintedText = (scene: PassportScene) => {
  const main = surfaceRecording();
  const surfaces: ReturnType<typeof surfaceRecording>[] = [];
  const painter = createMapPainter({
    ctx: main.ctx,
    scene,
    countLine: passportVoice("public", scene.bearer.firstName).countLine,
    measure: (text) => text.length * 6,
    onReady: () => undefined,
    createSurface: (width, height) => {
      const recording = surfaceRecording();

      surfaces.push(recording);

      return { canvas: { width, height } as unknown as HTMLCanvasElement, ctx: recording.ctx };
    },
  });

  for (const frame of mapFrames(scene)) {
    painter.paint(frame, {
      theme: "dark",
      viewport: VIEWPORT,
      dpr: 1,
      backingDpr: 1,
      reducedMotion: false,
    });
  }

  painter.destroy();

  return Array.flatMap([main, ...surfaces], ({ callsOf }) =>
    Array.map([...callsOf("fillText"), ...callsOf("strokeText")], ({ args }) => String(args[0])),
  );
};

describe("PassportStage public scene", () => {
  beforeEach(() => {
    STAGE.focusIndex = FOCUS_INDEX;
    vi.spyOn(Element.prototype, "animate").mockReturnValue(ANIMATION);
  });

  it("would leak names if the unscrubbed scene reached the canvas", () => {
    const painted = paintedText(RAW);

    expect(
      leaks(
        painted,
        Array.map(RAW.territories, ({ name }) => name),
      ),
    ).not.toEqual([]);
    expect(
      leaks(
        painted,
        Array.filter(RAW.names, (_, index) => index !== RAW.selfIndex),
      ),
    ).not.toEqual([]);
  });

  it.each([false, true])(
    "keeps entity and territory names off the public map, its labels and aria text (people %s)",
    async (showPeople) => {
      const voice = passportVoice("public", RAW.bearer.firstName);

      render(PassportStageHarness, { scene: RAW, variant: "public", showPeople });

      const map = await screen.findByRole("application", { name: voice.mapLabel });

      await fireEvent.keyDown(map, { key: "ArrowRight" });

      const staged = stagedScene();

      expect(await screen.findByText(focusAnnouncement(staged, FOCUS_INDEX))).not.toBeNull();
      expect(leaks(domText(), forbiddenNames(showPeople))).toEqual([]);
      expect(leaks(paintedText(staged), forbiddenNames(showPeople))).toEqual([]);
    },
  );

  it.each<PassportVariant>(["app", "public"])(
    "keeps territory names out of the territory chapter unless the variant is the app (%s)",
    async (variant) => {
      const voice = passportVoice(variant, RAW.bearer.firstName);

      render(PassportStageHarness, {
        scene: RAW,
        variant,
        showPeople: false,
        initialMode: "story",
      });

      await screen.findByRole("application", { name: voice.storyLabel });
      await fireEvent.keyDown(window, { key: "ArrowRight" });
      await fireEvent.keyDown(window, { key: "ArrowRight" });
      await screen.findByRole("heading", { name: voice.territoryTitle });

      expect(leaks(domText(), forbiddenNames(false)).length > 0).toBe(variant === "app");
    },
  );
});
