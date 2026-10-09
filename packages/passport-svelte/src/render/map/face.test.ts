import type { MapLook } from "#render/frame.ts";
import type { LoadedImage } from "#render/types.ts";
import type { MapPaint } from "./types";
import { describe, expect, it, vi } from "vitest";
import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
import { REDUCED_INTRO_MS } from "#model/intro.ts";
import { toScene } from "#model/scene.ts";
import { recordingContext } from "#render/recordingContext.ts";
import { mapFont, PASSPORT_THEMES } from "#render/theme.ts";
import { AVATAR_GREY } from "./avatar";
import { EASE_OUT, lerp } from "./curves";
import { createFaceSource, drawFace } from "./face";
import { restingLook } from "./look";

const THEME = PASSPORT_THEMES.dark;

const SCENE = toScene(makePassportFixture(PASSPORT_FIXTURES.thin));

const FACE_R = 40;

const CENTRE = { x: 500, y: 400 };

const IMAGE = { kind: "face" } as unknown as CanvasImageSource;

const PHOTO: LoadedImage = { image: IMAGE, width: 320, height: 256 };

const AVATAR = { url: "full.png", srcset: "a.webp 64w, b.webp 256w, c.webp 512w" };

const FACEHASH: LoadedImage = {
  image: { kind: "facehash" } as unknown as CanvasImageSource,
  width: 192,
  height: 192,
};

const BEARER = { memberId: "member-ada", name: "Ada Lovelace" };

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const paintAt = (introMs: number, centre = CENTRE, look: Partial<MapLook> = {}) => {
  const recording = recordingContext();
  const paint: MapPaint = {
    ctx: recording.ctx,
    scene: SCENE,
    theme: THEME,
    dark: true,
    frame: {
      view: { x: 0, y: 0, z: 1 },
      fit: 300,
      nowMs: 0,
      dtMs: 16,
      introMs,
      zoomVelocity: 0,
      moved: false,
      focus: { shown: null, amount: 0, keep: null, sinceMs: 0 },
      look: { ...restingLook(SCENE.world.territories.length), ...look },
    },
    viewport: { width: 1000, height: 800 },
    dpr: 2,
    backingDpr: 2,
    scale: 300,
    faceR: FACE_R,
    reducedMotion: false,
    cx: centre.x,
    cy: centre.y,
    sx: (x) => centre.x + x * 300,
    sy: (y) => centre.y + y * 300,
    textWidth: (text) => text.length * 6,
    createSurface: () => null,
  };

  return { paint, recording };
};

const sourceHarness = (pixels: Uint8ClampedArray | null) => {
  const recording = recordingContext();
  const onReady = vi.fn();
  const getImageData = vi.fn(() => {
    if (pixels === null) throw new DOMException("The canvas has been tainted", "SecurityError");

    return { data: pixels } as unknown as ImageData;
  });
  const canvas = { width: 256, height: 256 } as unknown as HTMLCanvasElement;
  const createSurface = vi.fn(() => ({ canvas, ctx: recording.ctx }));

  recording.ctx.getImageData = getImageData;

  return { recording, onReady, getImageData, canvas, createSurface };
};

const compositeFills = (recording: ReturnType<typeof recordingContext>) =>
  recording
    .callsOf("fillRect")
    .map(({ state }) => [state.globalCompositeOperation, state.fillStyle]);

describe("drawFace", () => {
  it("scales the face in from 0.92 and fades it over 300ms", () => {
    const at = (introMs: number) => {
      const { paint, recording } = paintAt(introMs);

      drawFace(paint, { image: IMAGE, name: "Ada Lovelace" });

      return recording;
    };

    expect(at(0).callsOf("arc")[0].args[2]).toBeCloseTo(FACE_R * 0.92, 9);
    expect(at(0).callsOf("stroke")[0].state.globalAlpha).toBe(0);
    expect(at(210).callsOf("arc")[0].args[2]).toBeCloseTo(
      FACE_R * lerp({ from: 0.92, to: 1, t: EASE_OUT(0.5) }),
      9,
    );
    expect(at(210).callsOf("stroke")[0].state.globalAlpha).toBeCloseTo(EASE_OUT(0.7), 9);
    expect(at(REDUCED_INTRO_MS).callsOf("arc")[0].args[2]).toBeCloseTo(FACE_R, 9);
  });

  it("clips the face to a disc and rings it in 3px violet", () => {
    const { paint, recording } = paintAt(REDUCED_INTRO_MS);

    drawFace(paint, { image: IMAGE, name: "Ada Lovelace" });

    expect(recording.calls.slice(0, 6).map(({ method }) => method)).toEqual([
      "save",
      "beginPath",
      "arc",
      "clip",
      "drawImage",
      "restore",
    ]);
    expect(recording.callsOf("drawImage")[0].args).toEqual([
      IMAGE,
      ...[460, 360, 80, 80].map((value) => expect.closeTo(value, 9)),
    ]);
    expect(recording.callsOf("stroke")[0].state).toMatchObject({
      lineWidth: 3,
      strokeStyle: THEME.yours,
      globalAlpha: 1,
    });
  });

  it("draws only the ring while the face image is not ready", () => {
    const { paint, recording } = paintAt(REDUCED_INTRO_MS);

    drawFace(paint, { image: null, name: "Ada Lovelace" });

    expect(recording.callsOf("drawImage")).toHaveLength(0);
    expect(recording.callsOf("clip")).toHaveLength(0);
    expect(recording.callsOf("stroke")).toHaveLength(1);
  });

  it("writes your name under a ground halo, rising 6px as it fades in", () => {
    const nameAt = (introMs: number) => {
      const { paint, recording } = paintAt(introMs);

      drawFace(paint, { image: IMAGE, name: "Ada Lovelace" });

      return { halo: recording.callsOf("strokeText")[0], text: recording.callsOf("fillText")[0] };
    };
    const rising = nameAt(210);
    const settled = nameAt(REDUCED_INTRO_MS);

    expect(rising.text.args).toEqual([
      "Ada Lovelace",
      500,
      expect.closeTo(400 + FACE_R + 20 + 6 * (1 - EASE_OUT(0.2)), 9),
    ]);
    expect(rising.text.state.globalAlpha).toBeCloseTo(EASE_OUT(0.2), 9);
    expect(settled.text.args).toEqual(["Ada Lovelace", 500, 400 + FACE_R + 20]);
    expect(settled.text.state).toMatchObject({
      font: mapFont(700, 18),
      fillStyle: THEME.fg,
      textAlign: "center",
      textBaseline: "middle",
      globalAlpha: 1,
    });
    expect(settled.halo.args).toEqual(settled.text.args);
    expect(settled.halo.state).toMatchObject({ lineWidth: 5, strokeStyle: THEME.ground });
  });

  it("fades only the name with the look's face name alpha", () => {
    const { paint, recording } = paintAt(REDUCED_INTRO_MS, CENTRE, { faceNameAlpha: 0.25 });

    drawFace(paint, { image: IMAGE, name: "Ada Lovelace" });

    expect(recording.callsOf("stroke")[0].state.globalAlpha).toBe(1);
    expect(recording.callsOf("fillText")[0].state.globalAlpha).toBe(0.25);
    expect(recording.callsOf("strokeText")[0].state.globalAlpha).toBe(0.25);
  });

  it("skips the face when you are far off screen", () => {
    const { paint, recording } = paintAt(REDUCED_INTRO_MS, { x: -200, y: 400 });

    drawFace(paint, { image: IMAGE, name: "Ada Lovelace" });

    expect(recording.calls).toHaveLength(0);
  });
});

describe("createFaceSource", () => {
  it("tritones a readable photo through the four face stops", async () => {
    const pixels = Uint8ClampedArray.of(0, 0, 0, 255, 255, 255, 255, 128);
    const { recording, onReady, canvas, createSurface } = sourceHarness(pixels);
    const loadImage = vi.fn(() => Promise.resolve(PHOTO));
    const face = createFaceSource({
      avatar: AVATAR,
      ...BEARER,
      theme: THEME,
      onReady,
      createSurface,
      loadImage,
    });

    expect(face.image()).toBeNull();

    await settle();

    expect(loadImage).toHaveBeenCalledExactlyOnceWith("b.webp", true);
    expect(createSurface).toHaveBeenCalledWith(256, 256);
    expect(recording.callsOf("drawImage")[0].args).toEqual([IMAGE, -32, 0, 320, 256]);
    expect(recording.callsOf("putImageData")).toHaveLength(1);
    expect([...pixels]).toEqual([12, 12, 14, 255, 233, 228, 255, 128]);
    expect(face.image()).toBe(canvas);
    expect(onReady).toHaveBeenCalledOnce();
  });

  it("falls back to a composited violet duotone when the pixels cannot be read", async () => {
    const { recording, onReady, getImageData, canvas, createSurface } = sourceHarness(null);
    const face = createFaceSource({
      avatar: AVATAR,
      ...BEARER,
      theme: THEME,
      onReady,
      createSurface,
      loadImage: () => Promise.resolve(PHOTO),
    });

    await settle();

    expect(getImageData).toHaveBeenCalledOnce();
    expect(recording.callsOf("putImageData")).toHaveLength(0);
    expect(compositeFills(recording)).toEqual([
      ["source-over", "#ffffff"],
      ["saturation", AVATAR_GREY],
      ["multiply", THEME.yours],
    ]);
    expect(face.image()).toBe(canvas);
    expect(onReady).toHaveBeenCalledOnce();
  });

  it("reloads without CORS for the duotone when the CORS request fails", async () => {
    const { recording, onReady, getImageData, createSurface } = sourceHarness(null);
    const loadImage = vi.fn((_url: string, cors: boolean) =>
      cors ? Promise.reject(new Error("cors")) : Promise.resolve(PHOTO),
    );

    createFaceSource({
      avatar: AVATAR,
      ...BEARER,
      theme: THEME,
      onReady,
      createSurface,
      loadImage,
    });
    await settle();

    expect(loadImage.mock.calls).toEqual([
      ["b.webp", true],
      ["b.webp", false],
    ]);
    expect(getImageData).not.toHaveBeenCalled();
    expect(compositeFills(recording).map(([operation]) => operation)).toEqual([
      "source-over",
      "saturation",
      "multiply",
    ]);
    expect(onReady).toHaveBeenCalledOnce();
  });

  it("falls back to your facehash when there is no photo or it fails to load", async () => {
    const { recording, onReady, canvas, createSurface } = sourceHarness(null);
    const loadImage = vi.fn(() => Promise.reject(new Error("gone")));
    const loadFacehash = vi.fn(() => Promise.resolve(FACEHASH));
    const withoutPhoto = createFaceSource({
      avatar: null,
      ...BEARER,
      theme: THEME,
      onReady,
      createSurface,
      loadImage,
      loadFacehash,
    });

    await settle();

    expect(withoutPhoto.image()).toBe(canvas);
    expect(loadImage).not.toHaveBeenCalled();
    expect(loadFacehash).toHaveBeenCalledExactlyOnceWith("member-ada", "Ada Lovelace");
    expect(recording.callsOf("drawImage")[0].args).toEqual([FACEHASH.image, 0, 0, 256, 256]);
    expect(recording.callsOf("fillText")).toHaveLength(0);
    expect(onReady).toHaveBeenCalledOnce();

    const broken = createFaceSource({
      avatar: AVATAR,
      ...BEARER,
      theme: THEME,
      onReady,
      createSurface,
      loadImage,
      loadFacehash,
    });

    await settle();

    expect(loadImage).toHaveBeenCalledTimes(2);
    expect(broken.image()).toBe(canvas);
    expect(loadFacehash).toHaveBeenCalledTimes(2);
    expect(onReady).toHaveBeenCalledTimes(2);
  });

  it("stays empty when even the facehash cannot load", async () => {
    const { onReady, createSurface } = sourceHarness(null);
    const face = createFaceSource({
      avatar: null,
      ...BEARER,
      theme: THEME,
      onReady,
      createSurface,
      loadFacehash: () => Promise.reject(new Error("no document")),
    });

    await settle();

    expect(face.image()).toBeNull();
    expect(onReady).not.toHaveBeenCalled();
  });

  it("ignores a photo that lands after destroy", async () => {
    const { onReady, createSurface } = sourceHarness(Uint8ClampedArray.of(0, 0, 0, 255));
    const face = createFaceSource({
      avatar: AVATAR,
      ...BEARER,
      theme: THEME,
      onReady,
      createSurface,
      loadImage: () => Promise.resolve(PHOTO),
    });

    face.destroy();
    await settle();

    expect(face.image()).toBeNull();
    expect(onReady).not.toHaveBeenCalled();
    expect(createSurface).not.toHaveBeenCalled();
  });
});
