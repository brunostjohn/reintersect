/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { Zero } from "@/lib/prefetch/types";
import type { ActivityEntry } from "./types";
import {
  ACTIVITY_LIKELY_PREFETCH_COUNT,
  activityEntryPrefetchJob,
  activityLikelyPrefetchJobs,
} from "./activityEntryPrefetch";

jest.mock("@reintersect/database/circleChat", () => ({ isChatCapableCircle: () => true }));
function mockQuery(name: string) {
  return (args: unknown) => ({ name, args });
}

jest.mock("@reintersect/zero", () => ({
  getAppStreamLogPageQuery: mockQuery("appStreams.log"),
  getCircleMembersCountQuery: mockQuery("circles.memberPage"),
  queries: {
    activity: { row: mockQuery("activity.row") },
    appStreams: {
      conversations: mockQuery("appStreams.conversations"),
      forCircle: mockQuery("appStreams.forCircle"),
    },
    calls: { byId: mockQuery("calls.byId") },
    circleChat: {
      conversations: mockQuery("circleChat.conversations"),
      streamEntry: mockQuery("circleChat.streamEntry"),
    },
    circles: { byId: mockQuery("circles.byId") },
    dmExtras: {
      moveRequest: mockQuery("dmExtras.moveRequest"),
      promise: mockQuery("dmExtras.promise"),
    },
    integrations: { workspaceIntegrations: mockQuery("integrations.workspaceIntegrations") },
  },
}));

function mockJob(name: string) {
  return (target: unknown, priority = "intent") => ({
    key: `${name}:${JSON.stringify(target)}`,
    priority,
    run: () => [{ cleanup: jest.fn(), name }],
  });
}

jest.mock("@/components/calls/recap/callRecapPrefetch", () => ({
  callRecapPrefetchJob: mockJob("recap"),
}));
jest.mock("@/components/circleChat/apps/appLogPrefetch", () => ({
  appLogPrefetchJob: mockJob("appLog"),
}));
jest.mock("@/components/circleChat/circleChatPrefetchJobs", () => ({
  circleChatPrefetchJob: mockJob("circleChat"),
  dmPrefetchJob: mockJob("dm"),
}));
jest.mock("@/components/posts/conversationPrefetch", () => ({
  conversationPrefetchJob: mockJob("conversation"),
}));
jest.mock("@/components/settings/settingsPrefetch", () => ({
  settingsPagePrefetchJob: mockJob("settings"),
}));
jest.mock("@/lib/prefetch/destinations/agentConversation", () => ({
  agentConversationPrefetchJob: mockJob("agent"),
}));

const CIRCLE = { id: "circle-2", name: "Launch", emoji: "🚀", slug: "launch", chat: true };

const ENTRY: ActivityEntry = {
  id: "item-2",
  subjectKind: "chatMessage",
  subjectId: "message-1",
  reason: "repliedToYou",
  actor: null,
  agentKind: null,
  circle: CIRCLE,
  postId: null,
  phase: null,
  title: "Launch",
  titleByMachine: false,
  verb: "reply",
  target: "message-1",
  unread: true,
  needsYou: true,
  requestVerbs: [],
  summary: null,
  unavailable: false,
  deleted: false,
  lastEventAt: 1000,
};

const destinationOf = (entry: ActivityEntry, chatEnabled = true) => {
  const job = activityEntryPrefetchJob({ entry, chatEnabled });
  const zero = { preload: jest.fn(() => ({ cleanup: jest.fn() })) } as unknown as Zero;

  return job === null ? null : job.run(zero).slice(1);
};

const namesOf = (entry: ActivityEntry, chatEnabled = true) =>
  destinationOf(entry, chatEnabled)?.map((handle) => (handle as { name?: string }).name) ?? null;

describe("activityEntryPrefetchJob", () => {
  it("keys by the activity item so press-in, visible and likely share one preload", () => {
    const intent = activityEntryPrefetchJob({ entry: ENTRY, chatEnabled: true });
    const likely = activityEntryPrefetchJob({ entry: ENTRY, chatEnabled: true }, "likely");

    expect(intent?.key).toBe("activity:item-2");
    expect(likely?.key).toBe(intent?.key);
    expect(likely?.priority).toBe("likely");
  });

  it("always warms the item the destination's activity chrome reads", () => {
    const zero = { preload: jest.fn(() => ({ cleanup: jest.fn() })) } as unknown as Zero;

    activityEntryPrefetchJob({ entry: ENTRY, chatEnabled: true })?.run(zero);

    expect(zero.preload).toHaveBeenCalledWith(
      { name: "activity.row", args: { id: "item-2" } },
      { ttl: "2m" },
    );
  });

  it("lands unfiled chat messages in the circle and filed ones in the pane", () => {
    expect(namesOf(ENTRY)).toEqual(["circleChat"]);
    expect(namesOf({ ...ENTRY, postId: "post-7" })).toEqual(["conversation"]);
    expect(namesOf(ENTRY, false)).toBeNull();
  });

  it("maps every routed subject to its destination", () => {
    const gone = { ...ENTRY, unavailable: true };

    expect(namesOf({ ...ENTRY, subjectKind: "conversation", postId: "post-7" })).toEqual([
      "conversation",
    ]);
    expect(namesOf({ ...ENTRY, subjectKind: "dm", subjectId: "member-kai" })).toEqual(["dm"]);
    expect(namesOf({ ...ENTRY, subjectKind: "agentChat", subjectId: "chat-1" })).toEqual(["agent"]);
    expect(namesOf({ ...gone, subjectKind: "integration" })).toEqual(["settings"]);
    expect(namesOf({ ...gone, subjectKind: "appStream", subjectId: "stream-1" })).toEqual([
      "appLog",
    ]);
    expect(
      namesOf({ ...gone, subjectKind: "call", postId: "post-7", reason: "callSummary" }),
    ).toEqual(["recap"]);
    expect(namesOf({ ...gone, subjectKind: "call", postId: "post-7", reason: "callLive" })).toEqual(
      ["conversation"],
    );
  });

  it("warms the queries the detail sheet reads instead of the full-screen destination", () => {
    const sheetQueries = (entry: ActivityEntry) => {
      const zero = { preload: jest.fn(() => ({ cleanup: jest.fn() })) } as unknown as Zero;

      activityEntryPrefetchJob({ entry, chatEnabled: true })?.run(zero);

      return (zero.preload as jest.Mock).mock.calls
        .map(([query]) => (query as { name: string }).name)
        .filter((name) => name !== "activity.row");
    };

    expect(sheetQueries({ ...ENTRY, subjectKind: "call", subjectId: "call-1" })).toEqual([
      "calls.byId",
      "circleChat.streamEntry",
    ]);
    expect(sheetQueries({ ...ENTRY, subjectKind: "integration" })).toEqual([
      "integrations.workspaceIntegrations",
    ]);
    expect(sheetQueries({ ...ENTRY, subjectKind: "appStream", subjectId: "stream-1" })).toEqual([
      "appStreams.forCircle",
      "appStreams.conversations",
      "appStreams.log",
    ]);
    expect(sheetQueries({ ...ENTRY, subjectKind: "circle", subjectId: "circle-2" })).toEqual([
      "circles.byId",
      "circleChat.conversations",
      "circleChat.conversations",
      "circles.memberPage",
    ]);
    expect(sheetQueries({ ...ENTRY, subjectKind: "moveRequest", subjectId: "move-1" })).toEqual([
      "dmExtras.moveRequest",
    ]);
  });

  it("warms the promise the promise sheet reads", () => {
    const zero = { preload: jest.fn(() => ({ cleanup: jest.fn() })) } as unknown as Zero;

    activityEntryPrefetchJob({
      entry: { ...ENTRY, subjectKind: "promise", subjectId: "promise-1", reason: "promiseDue" },
      chatEnabled: true,
    })?.run(zero);

    expect(zero.preload).toHaveBeenCalledWith(
      { name: "dmExtras.promise", args: { id: "promise-1" } },
      { ttl: "2m" },
    );
  });

  it("skips entries with nowhere to go", () => {
    expect(
      activityEntryPrefetchJob({
        entry: { ...ENTRY, subjectKind: "moveRequest", unavailable: true },
        chatEnabled: true,
      }),
    ).toBeNull();
  });
});

describe("activityLikelyPrefetchJobs", () => {
  it("warms the first 8 unread rows in list order and skips read ones", () => {
    const entries = Array.from(
      { length: 16 },
      (_, index): ActivityEntry => ({
        ...ENTRY,
        id: `item-${index}`,
        subjectKind: "dm",
        subjectId: `member-${index}`,
        circle: null,
        unread: index % 4 !== 1,
      }),
    );

    const jobs = activityLikelyPrefetchJobs({ entries, chatEnabled: true });

    expect(entries.filter(({ unread }) => unread)).toHaveLength(12);
    expect(jobs).toHaveLength(ACTIVITY_LIKELY_PREFETCH_COUNT);
    expect(jobs.every(({ priority }) => priority === "likely")).toBe(true);
    expect(jobs.map(({ key }) => key)).toEqual([
      "activity:item-0",
      "activity:item-2",
      "activity:item-3",
      "activity:item-4",
      "activity:item-6",
      "activity:item-7",
      "activity:item-8",
      "activity:item-10",
    ]);
  });
});
