import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { probeVideoFile } from "./probeVideoFile.ts";

const EMPTY = { durationMs: null, aspectRatio: null, posterBlob: null };

const videoFile = () =>
  new File([new Uint8Array([0, 0, 0, 24])], "clip.mp4", { type: "video/mp4" });

const lastVideo = () => {
  const video = vi
    .mocked(document.createElement)
    .mock.results.map((result) => result.value)
    .findLast((element): element is HTMLVideoElement => element instanceof HTMLVideoElement);
  if (!video) throw new Error("Expected a probe video element");
  return video;
};

const defineMetadata = (video: HTMLVideoElement, metadata: Record<string, number>) => {
  for (const [key, value] of Object.entries(metadata)) {
    Object.defineProperty(video, key, { configurable: true, value });
  }
};

describe("probeVideoFile", () => {
  const revokeObjectURL = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    vi.spyOn(document, "createElement");
    vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
    Object.assign(URL, { createObjectURL: vi.fn(() => "blob:probe"), revokeObjectURL });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    revokeObjectURL.mockReset();
  });

  it("resolves nulls and revokes the URL when metadata never arrives", async () => {
    const probe = probeVideoFile(videoFile());

    await vi.advanceTimersByTimeAsync(3000);

    await expect(probe).resolves.toEqual(EMPTY);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:probe");
  });

  it("resolves nulls when the file cannot be decoded", async () => {
    const probe = probeVideoFile(videoFile());

    lastVideo().dispatchEvent(new Event("error"));

    await expect(probe).resolves.toEqual(EMPTY);
    expect(revokeObjectURL).toHaveBeenCalledOnce();
  });

  it("resolves nulls when object URLs are unavailable", async () => {
    Object.assign(URL, {
      createObjectURL: () => {
        throw new Error("unsupported");
      },
    });

    await expect(probeVideoFile(videoFile())).resolves.toEqual(EMPTY);
    expect(revokeObjectURL).not.toHaveBeenCalled();
  });

  it("reads duration, a reduced aspect ratio and a poster frame", async () => {
    const poster = new Blob(["jpeg"], { type: "image/jpeg" });
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) => {
      callback(poster);
    });

    const probe = probeVideoFile(videoFile());
    const video = lastVideo();
    defineMetadata(video, { duration: 42.4321, videoHeight: 1080, videoWidth: 1920 });
    video.dispatchEvent(new Event("loadedmetadata"));
    video.dispatchEvent(new Event("seeked"));

    await expect(probe).resolves.toEqual({
      durationMs: 42_432,
      aspectRatio: "16:9",
      posterBlob: poster,
    });
    expect(drawImage).toHaveBeenCalledWith(video, 0, 0, 640, 360);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:probe");
  });

  it("keeps metadata when the poster frame cannot be drawn", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);

    const probe = probeVideoFile(videoFile());
    const video = lastVideo();
    defineMetadata(video, {
      duration: Number.POSITIVE_INFINITY,
      videoHeight: 1920,
      videoWidth: 1080,
    });
    video.dispatchEvent(new Event("loadedmetadata"));
    video.dispatchEvent(new Event("seeked"));

    await expect(probe).resolves.toEqual({
      durationMs: null,
      aspectRatio: "9:16",
      posterBlob: null,
    });
  });
});
