import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCircleAmbientActivity } from "./useCircleAmbientActivity.svelte";

interface ActivityPost {
  activity?: { id: string; teamId: string };
  id: string;
  postId: string;
  subscribers?: {
    lastSeenActivityId: string | null;
    notificationPreference?: string;
  };
}

interface ActivityQuery {
  complete: boolean;
  current: ActivityPost[] | undefined;
  error: unknown;
  stale: boolean;
}

interface CircleActivitySummary {
  actorId: string;
  createdAt: number;
  id: string;
  postId: string;
  replyId: null;
  teamId: string;
}

const ambientActivityMock = vi.hoisted(() => ({
  markActivitySeen: vi.fn(),
  mutate: vi.fn(),
  query: undefined as ActivityQuery | undefined,
  unseenActivityByPost: vi.fn((args: Record<string, unknown>) => args),
}));

vi.mock("@reintersect/zero", () => ({
  mutators: { teamMember: { markActivitySeen: ambientActivityMock.markActivitySeen } },
  queries: { circles: { unseenActivityByPost: ambientActivityMock.unseenActivityByPost } },
}));

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ mutate: ambientActivityMock.mutate }),
  useZeroQuery: (query: () => unknown) => {
    query();
    return ambientActivityMock.query;
  },
}));

const activitySummary = (id: string, teamId = "team-1"): CircleActivitySummary => ({
  actorId: "member-2",
  createdAt: 3,
  id,
  postId: "post-2",
  replyId: null,
  teamId,
});

const unreadRow = (id: string, activityId: string, teamId = "team-1"): ActivityPost => ({
  id,
  postId: "post-1",
  activity: { id: activityId, teamId },
  subscribers: undefined,
});

interface ChatMarks {
  latestStreamEntryId: string | null;
  chatReadEntryId: string | null;
}

const createAmbientActivity = (
  queryState?: Partial<ActivityQuery>,
  lastSeenActivityId: string | null = "activity-1",
) => {
  const query = $state<ActivityQuery>({
    complete: true,
    current: [unreadRow("feed-1", "activity-2"), unreadRow("feed-2", "activity-3")],
    error: undefined,
    stale: false,
    ...queryState,
  });
  ambientActivityMock.query = query;
  const state = $state({
    lastSeenActivityId,
    team: {
      id: "team-1",
      messageBoardActivity: activitySummary("activity-3") as CircleActivitySummary | undefined,
    },
    chat: null as ChatMarks | null,
  });
  const result: { ambientActivity?: ReturnType<typeof useCircleAmbientActivity> } = {};
  const cleanup = $effect.root(() => {
    result.ambientActivity = useCircleAmbientActivity(() => state);
  });

  flushSync();
  if (result.ambientActivity === undefined) throw new Error("Expected ambient activity state");

  return { ambientActivity: result.ambientActivity, cleanup, query, state };
};

const queryStateCases: [string, Partial<ActivityQuery>][] = [
  ["loading", { complete: false, current: undefined, error: undefined, stale: false }],
  [
    "error",
    { complete: false, current: undefined, error: new Error("query failed"), stale: false },
  ],
  ["complete empty", { complete: true, current: [], error: undefined, stale: false }],
];

describe("useCircleAmbientActivity", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ambientActivityMock.query = undefined;
  });

  it("reads a chat circle from its chat marker alone and never asks for board activity", () => {
    const { ambientActivity, cleanup, state } = createAmbientActivity();

    flushSync(() => {
      state.chat = { latestStreamEntryId: "entry-2", chatReadEntryId: "entry-2" };
    });

    expect(ambientActivity.isUnread).toBe(false);

    vi.clearAllMocks();
    flushSync(() => {
      state.chat = { latestStreamEntryId: "entry-3", chatReadEntryId: "entry-2" };
    });

    expect(ambientActivity.isUnread).toBe(true);
    expect(ambientActivityMock.unseenActivityByPost).not.toHaveBeenCalled();
    cleanup();
  });

  it("uses the circle watermark to subscribe and shows eligible unread post activity", () => {
    const { ambientActivity, cleanup } = createAmbientActivity();

    expect(ambientActivity.isUnread).toBe(true);
    expect(ambientActivityMock.unseenActivityByPost).toHaveBeenCalledWith({
      afterActivityId: "activity-1",
      teamId: "team-1",
    });
    expect(ambientActivityMock.markActivitySeen).not.toHaveBeenCalled();
    expect(ambientActivityMock.mutate).not.toHaveBeenCalled();
    cleanup();
  });

  it("treats a null post read marker as unread when activity exists", () => {
    const { ambientActivity, cleanup, query } = createAmbientActivity({
      current: [
        {
          id: "feed-1",
          postId: "post-1",
          activity: { id: "activity-2", teamId: "team-1" },
          subscribers: { lastSeenActivityId: null },
        },
      ],
    });

    flushSync(() => {
      query.current = [
        {
          id: "feed-1",
          postId: "post-1",
          activity: { id: "activity-2", teamId: "team-1" },
          subscribers: { lastSeenActivityId: null },
        },
      ];
    });

    expect(ambientActivity.isUnread).toBe(true);
    cleanup();
  });

  it("waits for the subscriber preference before showing incomplete activity", () => {
    const { ambientActivity, cleanup, query } = createAmbientActivity({
      complete: false,
      current: [unreadRow("feed-1", "activity-2")],
    });

    expect(ambientActivity.isUnread).toBe(false);

    flushSync(() => {
      query.complete = true;
      query.current = [
        {
          id: "feed-1",
          postId: "post-1",
          activity: { id: "activity-2", teamId: "team-1" },
          subscribers: { lastSeenActivityId: null, notificationPreference: "muted" },
        },
      ];
    });
    expect(ambientActivity.isUnread).toBe(false);

    flushSync(() => {
      query.current = [unreadRow("feed-1", "activity-2")];
    });
    expect(ambientActivity.isUnread).toBe(true);
    cleanup();
  });

  it("clears the dot when all eligible post activity is read", () => {
    const { ambientActivity, cleanup, query } = createAmbientActivity();

    flushSync(() => {
      query.current = [
        {
          id: "feed-1",
          postId: "post-1",
          activity: { id: "activity-2", teamId: "team-1" },
          subscribers: { lastSeenActivityId: "activity-2" },
        },
        {
          id: "feed-2",
          postId: "post-2",
          activity: { id: "activity-3", teamId: "team-1" },
          subscribers: { lastSeenActivityId: "activity-3" },
        },
      ];
    });

    expect(ambientActivity.isUnread).toBe(false);
    expect(ambientActivityMock.markActivitySeen).not.toHaveBeenCalled();
    expect(ambientActivityMock.mutate).not.toHaveBeenCalled();
    cleanup();
  });

  it("shows new activity after a read marker advances", () => {
    const { ambientActivity, cleanup, query, state } = createAmbientActivity({
      current: [
        {
          id: "feed-1",
          postId: "post-1",
          activity: { id: "activity-3", teamId: "team-1" },
          subscribers: { lastSeenActivityId: "activity-3" },
        },
      ],
    });

    expect(ambientActivity.isUnread).toBe(false);

    flushSync(() => {
      state.team.messageBoardActivity = activitySummary("activity-4");
      query.current = [
        {
          id: "feed-1",
          postId: "post-1",
          activity: { id: "activity-4", teamId: "team-1" },
          subscribers: { lastSeenActivityId: "activity-3" },
        },
      ];
    });

    expect(ambientActivity.isUnread).toBe(true);
    cleanup();
  });

  it("clears and restores the dot as a post is muted and unmuted", () => {
    const { ambientActivity, cleanup, query } = createAmbientActivity({
      current: [
        {
          id: "feed-1",
          postId: "post-1",
          activity: { id: "activity-2", teamId: "team-1" },
          subscribers: { lastSeenActivityId: "activity-1", notificationPreference: "default" },
        },
      ],
    });

    expect(ambientActivity.isUnread).toBe(true);

    flushSync(() => {
      query.current = [
        {
          id: "feed-1",
          postId: "post-1",
          activity: { id: "activity-2", teamId: "team-1" },
          subscribers: { lastSeenActivityId: "activity-1", notificationPreference: "muted" },
        },
      ];
    });
    expect(ambientActivity.isUnread).toBe(false);

    flushSync(() => {
      query.current = [
        {
          id: "feed-1",
          postId: "post-1",
          activity: { id: "activity-2", teamId: "team-1" },
          subscribers: { lastSeenActivityId: "activity-1", notificationPreference: "default" },
        },
      ];
    });
    expect(ambientActivity.isUnread).toBe(true);
    cleanup();
  });

  it("keeps other unread posts visible when one post is muted", () => {
    const { ambientActivity, cleanup, query } = createAmbientActivity();

    flushSync(() => {
      query.current = [
        {
          id: "feed-1",
          postId: "post-1",
          activity: { id: "activity-3", teamId: "team-1" },
          subscribers: { lastSeenActivityId: "activity-1", notificationPreference: "muted" },
        },
        {
          id: "feed-2",
          postId: "post-2",
          activity: { id: "activity-2", teamId: "team-1" },
          subscribers: { lastSeenActivityId: "activity-1", notificationPreference: "default" },
        },
      ];
    });
    expect(ambientActivity.isUnread).toBe(true);

    flushSync(() => {
      query.current = [
        {
          id: "feed-1",
          postId: "post-1",
          activity: { id: "activity-3", teamId: "team-1" },
          subscribers: { lastSeenActivityId: "activity-1", notificationPreference: "muted" },
        },
        {
          id: "feed-2",
          postId: "post-2",
          activity: { id: "activity-2", teamId: "team-1" },
          subscribers: { lastSeenActivityId: "activity-2", notificationPreference: "default" },
        },
      ];
    });
    expect(ambientActivity.isUnread).toBe(false);
    cleanup();
  });

  it.each(queryStateCases)(
    "does not show a dot for a %s query without rows",
    (_state, queryState) => {
      const { ambientActivity, cleanup } = createAmbientActivity(queryState);

      expect(ambientActivity.isUnread).toBe(false);
      cleanup();
    },
  );

  it("does not show a dot for a row without eligible activity", () => {
    const { ambientActivity, cleanup, query } = createAmbientActivity();

    flushSync(() => {
      query.current = [
        { id: "feed-1", postId: "post-1", activity: undefined, subscribers: undefined },
      ];
    });

    expect(ambientActivity.isUnread).toBe(false);
    cleanup();
  });

  it("does not subscribe when the latest eligible summary is already seen", () => {
    const { ambientActivity, cleanup } = createAmbientActivity(undefined, "activity-3");

    expect(ambientActivity.isUnread).toBe(false);
    expect(ambientActivityMock.unseenActivityByPost).not.toHaveBeenCalled();
    cleanup();
  });

  it("ignores old rows after switching circles before the query view updates", () => {
    const { ambientActivity, cleanup, state } = createAmbientActivity();

    flushSync(() => {
      state.team.id = "team-2";
      state.team.messageBoardActivity = activitySummary("activity-3", "team-2");
    });

    expect(ambientActivity.isUnread).toBe(false);
    cleanup();
  });

  it("ignores cached rows at or before an advanced circle watermark", () => {
    const { ambientActivity, cleanup, query, state } = createAmbientActivity({
      current: [unreadRow("feed-1", "activity-2")],
    });

    flushSync(() => {
      state.lastSeenActivityId = "activity-2";
      query.current = [unreadRow("feed-1", "activity-2")];
    });

    expect(ambientActivity.isUnread).toBe(false);
    cleanup();
  });
});
