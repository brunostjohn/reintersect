import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import VideoSurfaceTest from "./VideoSurface.test.svelte";

vi.mock("./loadMediaElements.ts", () => ({
  loadMediaElements: () => Promise.resolve(),
  mediaElementsLoaded: () => true,
}));

afterEach(cleanup);

const FILE_SRC = "https://api.example.com/link/embed/screen-studio/ZwyKdN4t/video";
const PLAYBACK_ID = "DS00Spx1CV902MCtPj5WknGlR102V5HFkDe";
const TOKENS = { playback: "playback-token", thumbnail: "", storyboard: "" };

describe("VideoSurface", () => {
  it("plays a plain file through a native video element", () => {
    const { container } = render(VideoSurfaceTest, { src: FILE_SRC });
    const video = container.querySelector("media-controller > video");

    expect(video?.getAttribute("slot")).toBe("media");
    expect(video?.getAttribute("src")).toBe(FILE_SRC);
    expect(video?.getAttribute("preload")).toBe("metadata");
    expect(video?.hasAttribute("playsinline")).toBe(true);
    expect(video?.hasAttribute("crossorigin")).toBe(false);
    expect(video?.querySelector("track")).toBeNull();
    expect(container.querySelector("mux-video")).toBeNull();
    expect(container.querySelector("media-control-bar")).not.toBeNull();
  });

  it("starts a plain file at the requested moment", () => {
    const { container } = render(VideoSurfaceTest, { src: FILE_SRC, startAtMs: 30_500 });

    expect(container.querySelector("video")?.getAttribute("src")).toBe(`${FILE_SRC}#t=30.5`);
  });

  it("prefers the file over a Mux playback id", () => {
    const { container } = render(VideoSurfaceTest, {
      src: FILE_SRC,
      playbackId: PLAYBACK_ID,
      tokens: TOKENS,
    });

    expect(container.querySelector("video")).not.toBeNull();
    expect(container.querySelector("mux-video")).toBeNull();
  });

  it("keeps Mux playback on mux-video without a file", () => {
    const { container } = render(VideoSurfaceTest, { playbackId: PLAYBACK_ID, tokens: TOKENS });
    const mux = container.querySelector("media-controller > mux-video");

    expect(mux?.getAttribute("playback-id")).toBe(PLAYBACK_ID);
    expect(mux?.getAttribute("playback-token")).toBe(TOKENS.playback);
    expect(mux?.getAttribute("crossorigin")).toBe("anonymous");
    expect(mux?.querySelector("track")?.getAttribute("src")).toBe(
      `https://image.mux.com/${PLAYBACK_ID}/storyboard.vtt`,
    );
    expect(container.querySelector("video")).toBeNull();
  });
});
