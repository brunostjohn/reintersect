// @vitest-environment jsdom

import { Option } from "effect";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { provideConversationVideo } from "./provideConversationVideo.svelte";

const mocks = vi.hoisted(() => ({
  requestSeek: vi.fn(),
  replaceState: vi.fn(),
  page: { url: new URL("https://dashboard.test"), state: { from: "test" } },
  params: { current: undefined as unknown },
}));

vi.mock("@reintersect/tiptap-svelte", () => ({
  provideVideoPlayerRegistry: () => ({ requestSeek: mocks.requestSeek }),
}));
vi.mock("$app/navigation", () => ({ replaceState: mocks.replaceState }));
vi.mock("$app/state", () => ({ page: mocks.page }));
vi.mock("$lib/hooks", () => ({ useVideoMomentParams: () => mocks.params }));

const CONVERSATION_URL = "https://dashboard.test/agents/conversation-1";

describe("provideConversationVideo", () => {
  const roots: (() => void)[] = [];
  const provide = () => {
    roots.push($effect.root(() => provideConversationVideo()));
    flushSync();
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.params.current = Option.none();
    mocks.page.url = new URL(CONVERSATION_URL);
  });

  afterEach(() => {
    roots.splice(0).forEach((dispose) => {
      dispose();
    });
  });

  it("seeks to a cited moment and strips the moment from the URL", () => {
    mocks.page.url = new URL(`${CONVERSATION_URL}?video=file-upload-1&t=83&panel=files`);
    mocks.params.current = Option.some({ fileUploadId: "file-upload-1", timeMs: 83_000 });

    provide();

    expect(mocks.requestSeek).toHaveBeenCalledWith("file-upload-1", 83_000);
    expect(mocks.replaceState).toHaveBeenCalledWith(
      new URL(`${CONVERSATION_URL}?panel=files`),
      mocks.page.state,
    );
  });

  it("leaves the URL alone without a cited moment", () => {
    provide();

    expect(mocks.requestSeek).not.toHaveBeenCalled();
    expect(mocks.replaceState).not.toHaveBeenCalled();
  });
});
