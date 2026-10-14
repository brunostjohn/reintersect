// @vitest-environment jsdom

import type { PostPublication } from "./publishPost.svelte";
import type { ComposerPersistence, ComposerPublicationAttempt, ComposerSource } from "./types";
import { flushSync, mount, tick, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { composerState } from "./composerState.svelte";
import PostComposerSessionHarness from "./PostComposerSessionHarness.test.svelte";

const mocks = vi.hoisted(() => ({
  capture: vi.fn(),
  finalizeClose: vi.fn(),
  goto: vi.fn(),
  page: { url: new URL("https://example.com/circles/source") },
  publish: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("$app/navigation", () => ({ goto: mocks.goto }));
vi.mock("$app/state", () => ({ page: mocks.page }));
vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));
vi.mock("$lib/components/composer/publishPost.svelte", () => ({
  createPostPublisher: () => ({ isPending: false, publish: mocks.publish }),
}));
vi.mock("svelte-sonner", () => ({ toast: { error: mocks.toastError } }));

const mounted: Array<ReturnType<typeof mount>> = [];

const createPersistence = (recovery: ComposerSource | null) => {
  const attempt: ComposerPublicationAttempt = {
    settleClient: vi.fn(),
    settleServer: vi.fn((settlement) => (settlement.outcome === "rejected" ? recovery : null)),
  };
  const persistence: ComposerPersistence = {
    teamId: "circle-id",
    capturesAbandonment: false,
    hasUnresolvedUploads: false,
    publicationDraftId: "draft-id",
    requestClose: () => ({ type: "close" }),
    beginPublish: vi.fn(() => attempt),
  };
  return { attempt, persistence };
};

const publication = (options: {
  client: Promise<boolean>;
  server: Promise<boolean>;
}): PostPublication => ({
  postId: "post-id",
  path: "/circles/circle-slug/conversation/post-id",
  ...options,
});

const mountHarness = (persistence: ComposerPersistence, autoFocus = true) => {
  const harness = mount(PostComposerSessionHarness, {
    props: {
      autoFocus,
      persistence,
      finalizeClose: () => {
        mocks.finalizeClose();
        composerState.open = false;
        composerState.finishWorkingSession();
      },
    },
    target: document.body,
  });
  mounted.push(harness);
  flushSync();
  return harness;
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.page.url = new URL("https://example.com/circles/source");
  mocks.goto.mockImplementation((destination: string) => {
    mocks.page.url = new URL(destination, mocks.page.url.origin);
    return Promise.resolve();
  });
  composerState.open = false;
  composerState.finishWorkingSession();
  composerState.takePendingCircleId();
  composerState.takePendingSavedDraftId();
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

describe("usePostComposerSession", () => {
  it("does not focus an editor when automatic focus is disabled", async () => {
    const { persistence } = createPersistence(null);
    const harness = mountHarness(persistence, false);

    await tick();
    await Promise.resolve();

    expect(harness.titleIsFocused()).toBe(false);
  });

  it("keeps the composer open after client publication rejection", async () => {
    const { attempt, persistence } = createPersistence(null);
    mocks.publish.mockReturnValue(
      publication({ client: Promise.resolve(false), server: Promise.resolve(false) }),
    );
    composerState.openFrom({ entrypoint: "circle_post_box" });
    const harness = mountHarness(persistence);

    await harness.submit();

    expect(persistence.beginPublish).toHaveBeenCalledOnce();
    expect(attempt.settleClient).toHaveBeenCalledExactlyOnceWith("rejected");
    expect(mocks.finalizeClose).not.toHaveBeenCalled();
    expect(mocks.goto).not.toHaveBeenCalled();
    expect(composerState.open).toBe(true);
  });

  it("closes before settling client acceptance with persistence", async () => {
    const { attempt, persistence } = createPersistence(null);
    mocks.publish.mockReturnValue(
      publication({ client: Promise.resolve(true), server: Promise.resolve(true) }),
    );
    composerState.openFrom({ entrypoint: "circle_post_box" });
    const harness = mountHarness(persistence);

    await harness.submit();

    expect(mocks.finalizeClose).toHaveBeenCalledOnce();
    expect(attempt.settleClient).toHaveBeenCalledExactlyOnceWith("accepted");
    expect(mocks.finalizeClose.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(attempt.settleClient).mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("returns to and reopens a saved draft after server publication rejection", async () => {
    const server = Promise.withResolvers<boolean>();
    const { persistence } = createPersistence({ type: "draft", draftId: "draft-id" });
    mocks.publish.mockReturnValue(
      publication({ client: Promise.resolve(true), server: server.promise }),
    );
    composerState.openSavedDraft("draft-id");
    const harness = mountHarness(persistence);

    await harness.submit();
    server.resolve(false);

    await vi.waitFor(() => {
      expect(composerState.source).toEqual({ type: "draft", draftId: "draft-id" });
      expect(composerState.open).toBe(true);
    });
    expect(mocks.goto).toHaveBeenNthCalledWith(1, "/circles/circle-slug/conversation/post-id");
    expect(mocks.goto).toHaveBeenNthCalledWith(2, "/circles/source");
  });
});
