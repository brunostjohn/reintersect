import type { LoadedImage } from "#render/types.ts";
import type { ScenePerson } from "#types.ts";
import { describe, expect, it, vi } from "vitest";
import { recordingContext } from "#render/recordingContext.ts";
import { createPeopleFaces } from "./peopleFaces";

const PHOTO: LoadedImage = {
  image: { kind: "photo" } as unknown as CanvasImageSource,
  width: 200,
  height: 100,
};

const FACEHASH: LoadedImage = {
  image: { kind: "facehash" } as unknown as CanvasImageSource,
  width: 192,
  height: 192,
};

const AVATAR = { url: "full.png", srcset: "a.webp 64w, b.webp 128w" };

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const personOf = (memberId: string, avatar: ScenePerson["avatar"]): ScenePerson => ({
  memberId,
  node: 1,
  name: `Person ${memberId}`,
  avatar,
  score: 1,
  sharedConversations: 1,
  sharedDecisions: 0,
  sharedCalls: 0,
  directMessages: 0,
});

const harness = () => {
  const recording = recordingContext();
  const canvases: HTMLCanvasElement[] = [];
  const onReady = vi.fn();
  const createSurface = vi.fn((width: number, height: number) => {
    const canvas = { width, height } as unknown as HTMLCanvasElement;

    canvases.push(canvas);

    return { canvas, ctx: recording.ctx };
  });

  return { recording, canvases, onReady, createSurface };
};

describe("createPeopleFaces", () => {
  it("covers each person's photo into a 96px square, CORS first", async () => {
    const { recording, canvases, onReady, createSurface } = harness();
    const loadImage = vi.fn(() => Promise.resolve(PHOTO));
    const loadFacehash = vi.fn(() => Promise.resolve(FACEHASH));
    const faces = createPeopleFaces({
      people: [personOf("p0", AVATAR)],
      onReady,
      createSurface,
      loadImage,
      loadFacehash,
    });

    expect(faces.image("p0")).toBeNull();

    await settle();

    expect(loadImage).toHaveBeenCalledExactlyOnceWith("b.webp", true);
    expect(loadFacehash).not.toHaveBeenCalled();
    expect(createSurface).toHaveBeenCalledExactlyOnceWith(96, 96);
    expect(recording.callsOf("drawImage")[0].args).toEqual([PHOTO.image, -48, 0, 192, 96]);
    expect(recording.touched.has("filter")).toBe(false);
    expect(faces.image("p0")).toBe(canvases[0]);
    expect(onReady).toHaveBeenCalledOnce();
  });

  it("retries without CORS, then falls back to the facehash", async () => {
    const { recording, onReady, createSurface } = harness();
    const loadImage = vi.fn((_url: string, cors: boolean) =>
      cors ? Promise.reject(new Error("cors")) : Promise.resolve(PHOTO),
    );
    const broken = vi.fn(() => Promise.reject(new Error("gone")));
    const loadFacehash = vi.fn(() => Promise.resolve(FACEHASH));

    createPeopleFaces({
      people: [personOf("p0", AVATAR)],
      onReady,
      createSurface,
      loadImage,
      loadFacehash,
    });
    createPeopleFaces({
      people: [personOf("p1", AVATAR), personOf("p2", null)],
      onReady,
      createSurface,
      loadImage: broken,
      loadFacehash,
    });
    await settle();

    expect(loadImage.mock.calls).toEqual([
      ["b.webp", true],
      ["b.webp", false],
    ]);
    expect(broken).toHaveBeenCalledTimes(2);
    expect(loadFacehash.mock.calls).toEqual([
      ["p2", "Person p2"],
      ["p1", "Person p1"],
    ]);
    const drawn = recording.callsOf("drawImage").map(({ args }) => args[0]);

    expect(drawn.filter((image) => image === PHOTO.image)).toHaveLength(1);
    expect(drawn.filter((image) => image === FACEHASH.image)).toHaveLength(2);
    expect(onReady).toHaveBeenCalledTimes(3);
  });

  it("stays empty when nothing loads and ignores faces that land after destroy", async () => {
    const { onReady, createSurface } = harness();
    const faces = createPeopleFaces({
      people: [personOf("p0", null)],
      onReady,
      createSurface,
      loadFacehash: () => Promise.reject(new Error("no document")),
    });
    const late = createPeopleFaces({
      people: [personOf("p1", null)],
      onReady,
      createSurface,
      loadFacehash: () => Promise.resolve(FACEHASH),
    });

    late.destroy();
    await settle();

    expect(faces.image("p0")).toBeNull();
    expect(late.image("p1")).toBeNull();
    expect(createSurface).not.toHaveBeenCalled();
    expect(onReady).not.toHaveBeenCalled();
  });
});
