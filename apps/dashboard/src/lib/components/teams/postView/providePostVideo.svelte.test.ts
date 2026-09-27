// @vitest-environment jsdom

import { Option } from "effect";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { providePostVideo } from "./providePostVideo.svelte";

const mocks = vi.hoisted(() => ({
  requestSeek: vi.fn(),
  setVideoMomentActions: vi.fn(),
  replaceState: vi.fn(),
  page: { url: new URL("https://dashboard.test"), state: { from: "test" } },
  params: { current: undefined as unknown },
}));

vi.mock("@reintersect/tiptap-svelte", () => ({
  provideVideoPlayerRegistry: () => ({ requestSeek: mocks.requestSeek }),
  setVideoMomentActions: mocks.setVideoMomentActions,
}));
vi.mock("$app/navigation", () => ({ replaceState: mocks.replaceState }));
vi.mock("$app/state", () => ({ page: mocks.page }));
vi.mock("$lib/hooks", () => ({ useVideoMomentParams: () => mocks.params }));
vi.mock("$lib/components/teams/postView/postVideoMoments.svelte", () => ({
  providePostVideoMoments: () => ({ actionsFor: (target: unknown) => ({ target }) }),
}));

const POST_URL = "https://dashboard.test/circle/post-1";

describe("providePostVideo", () => {
  const roots: (() => void)[] = [];
  const provide = () => {
    roots.push($effect.root(() => providePostVideo(() => ({ id: "post-1" }), vi.fn() as never)));
    flushSync();
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.params.current = Option.none();
    mocks.page.url = new URL(POST_URL);
  });

  afterEach(() => {
    roots.splice(0).forEach((dispose) => {
      dispose();
    });
  });

  it("provides the post moment actions", () => {
    provide();

    expect(mocks.setVideoMomentActions).toHaveBeenCalledWith({ target: { kind: "post" } });
  });

  it("seeks to a permalinked moment and strips the moment from the URL", () => {
    mocks.page.url = new URL(`${POST_URL}?video=file-upload-1&t=42&tab=replies`);
    mocks.params.current = Option.some({ fileUploadId: "file-upload-1", timeMs: 42_000 });

    provide();

    expect(mocks.requestSeek).toHaveBeenCalledWith("file-upload-1", 42_000);
    expect(mocks.replaceState).toHaveBeenCalledWith(
      new URL(`${POST_URL}?tab=replies`),
      mocks.page.state,
    );
  });

  it("leaves the URL alone without a permalinked moment", () => {
    provide();

    expect(mocks.requestSeek).not.toHaveBeenCalled();
    expect(mocks.replaceState).not.toHaveBeenCalled();
  });
});
