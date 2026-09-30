import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCircleAmbientActivity } from "./useCircleAmbientActivity.svelte";

const ambientActivityMock = vi.hoisted(() => {
  const query: {
    current: { id: string } | undefined;
    error: unknown;
    notFound: boolean;
    stale: boolean;
  } = {
    current: undefined,
    error: undefined,
    notFound: false,
    stale: false,
  };
  const beginAdvance = vi.fn(() => true);
  const retryAdvance = vi.fn();
  const markActivitySeen = vi.fn((args: Record<string, unknown>) => ({
    args,
    mutator: "teamMember.markActivitySeen",
  }));
  const mutate = vi.fn(() => ({ server: Promise.resolve({ type: "success" }) }));

  return {
    startup: undefined as { pending: boolean } | undefined,
    beginAdvance,
    markActivitySeen,
    mutate,
    page: { url: new URL("https://app.reintersect.com/circles/general/conversation/post-1") },
    query,
    retryAdvance,
  };
});

vi.mock("@reintersect/zero", () => ({
  mutators: { teamMember: { markActivitySeen: ambientActivityMock.markActivitySeen } },
  queries: { circles: {} },
}));

vi.mock("$lib/stores/appStartup.svelte", () => ({
  useAppStartup: () => ambientActivityMock.startup,
}));

vi.mock("$app/state", () => ({ page: ambientActivityMock.page }));

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ mutate: ambientActivityMock.mutate }),
  useZeroQuery: () => ambientActivityMock.query,
}));

vi.mock("$lib/stores/circleActivityVisit.svelte", () => ({
  useCircleActivityVisitContext: () => ({
    beginAdvance: ambientActivityMock.beginAdvance,
    retryAdvance: ambientActivityMock.retryAdvance,
  }),
}));

const createAmbientActivity = () => {
  const state: { ambientActivity?: ReturnType<typeof useCircleAmbientActivity> } = {};
  const cleanup = $effect.root(() => {
    state.ambientActivity = useCircleAmbientActivity(() => ({
      lastSeenActivityId: "activity-1",
      team: {
        id: "team-1",
        messageBoardActivity: {
          actorId: "member-2",
          createdAt: 2,
          id: "activity-2",
          postId: "post-1",
          replyId: null,
          teamId: "team-1",
        },
      },
    }));
  });

  flushSync();
  if (state.ambientActivity === undefined) throw new Error("Expected ambient activity state");

  return { ambientActivity: state.ambientActivity, cleanup };
};

describe("useCircleAmbientActivity", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ambientActivityMock.startup = undefined;
  });

  it.each([
    {
      current: undefined,
      error: undefined,
      expected: false,
      name: "loading state does not show unread activity",
      stale: false,
    },
    {
      current: { id: "activity-outside-post" },
      error: undefined,
      expected: true,
      name: "cached incomplete state shows unread activity",
      stale: false,
    },
    {
      current: { id: "activity-outside-post" },
      error: undefined,
      expected: false,
      name: "stale state does not reuse the previous result",
      stale: true,
    },
    {
      current: { id: "activity-outside-post" },
      error: new Error("query failed"),
      expected: false,
      name: "error state does not show unread activity",
      stale: false,
    },
  ])("$name", ({ current, error, expected, stale }) => {
    ambientActivityMock.query.current = current;
    ambientActivityMock.query.error = error;
    ambientActivityMock.query.notFound = false;
    ambientActivityMock.query.stale = stale;
    const { ambientActivity, cleanup } = createAmbientActivity();

    expect(ambientActivity.isUnread).toBe(expected);
    cleanup();
  });

  it("waits for startup reveal before advancing the ambient circle watermark", () => {
    const startup = $state({ pending: true });
    ambientActivityMock.startup = startup;
    ambientActivityMock.query.current = undefined;
    ambientActivityMock.query.error = undefined;
    ambientActivityMock.query.notFound = true;
    ambientActivityMock.query.stale = false;
    const { cleanup } = createAmbientActivity();
    expect(ambientActivityMock.beginAdvance).not.toHaveBeenCalled();
    expect(ambientActivityMock.mutate).not.toHaveBeenCalled();
    startup.pending = false;
    flushSync();
    expect(ambientActivityMock.mutate).toHaveBeenCalledOnce();
    cleanup();
  });

  it("advances the circle watermark after the open post is the only unseen activity", () => {
    ambientActivityMock.query.current = undefined;
    ambientActivityMock.query.error = undefined;
    ambientActivityMock.query.notFound = true;
    ambientActivityMock.query.stale = false;
    const { ambientActivity, cleanup } = createAmbientActivity();

    expect(ambientActivity.isUnread).toBe(false);
    expect(ambientActivityMock.beginAdvance).toHaveBeenCalledWith("team-1", "activity-2");
    expect(ambientActivityMock.markActivitySeen).toHaveBeenCalledWith({
      teamId: "team-1",
      throughActivityId: "activity-2",
    });
    expect(ambientActivityMock.mutate).toHaveBeenCalledWith({
      args: {
        teamId: "team-1",
        throughActivityId: "activity-2",
      },
      mutator: "teamMember.markActivitySeen",
    });
    cleanup();
  });

  it("does not advance the watermark while another post has unseen activity", () => {
    ambientActivityMock.query.current = { id: "activity-outside-post" };
    ambientActivityMock.query.error = undefined;
    ambientActivityMock.query.notFound = false;
    ambientActivityMock.query.stale = false;
    const { ambientActivity, cleanup } = createAmbientActivity();

    expect(ambientActivity.isUnread).toBe(true);
    expect(ambientActivityMock.beginAdvance).not.toHaveBeenCalled();
    expect(ambientActivityMock.mutate).not.toHaveBeenCalled();
    cleanup();
  });

  it("does not advance from a stale completed-empty result", () => {
    ambientActivityMock.query.current = undefined;
    ambientActivityMock.query.error = undefined;
    ambientActivityMock.query.notFound = true;
    ambientActivityMock.query.stale = true;
    const { ambientActivity, cleanup } = createAmbientActivity();

    expect(ambientActivity.isUnread).toBe(false);
    expect(ambientActivityMock.beginAdvance).not.toHaveBeenCalled();
    expect(ambientActivityMock.mutate).not.toHaveBeenCalled();
    cleanup();
  });

  it("releases the advance after a server rejection", async () => {
    ambientActivityMock.query.current = undefined;
    ambientActivityMock.query.error = undefined;
    ambientActivityMock.query.notFound = true;
    ambientActivityMock.query.stale = false;
    ambientActivityMock.mutate.mockReturnValueOnce({
      server: Promise.resolve({ type: "error" }),
    });
    const { cleanup } = createAmbientActivity();

    await Promise.resolve();

    expect(ambientActivityMock.retryAdvance).toHaveBeenCalledWith("team-1", "activity-2");
    cleanup();
  });
});
