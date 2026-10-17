/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { CircleSignal } from "@/components/circlesAll/circleSignals";
import { circleChatOpenTarget } from "@/components/circleChat/circleChatOpenTarget";
import { readStateOf, teamHeadOf } from "@/components/circlesAll/circleStateFixtures";
import {
  circleChatPreloadCircles,
  circleChatPreloadTargets,
  nextHeldTargets,
  preloadTargetsKey,
} from "./circleChatPreloadTargets";

jest.mock("@reintersect/effect/schema", () => ({
  CIRCLE_AGENT_ACTOR_ID: "circle-agent",
  isEveryoneCircle: jest.fn(() => false),
}));
jest.mock("@reintersect/zero/helpers", () =>
  jest.requireActual("@/components/chat/model/jestMocks").zeroHelpersMock(),
);
jest.mock("@/components/chat/model/rows", () => ({ streamRow: jest.fn() }));

interface SignalFields {
  readonly kind?: "chat" | "posts";
  readonly external?: boolean;
  readonly read?: string | null;
  readonly latest?: string | null;
  readonly hasNew?: boolean;
  readonly muted?: boolean;
  readonly waitingCount?: number;
  readonly mentionCount?: number;
  readonly pinPosition?: string | null;
  readonly lastVisitedAt?: number | null;
}

const signal = (
  teamId: string,
  {
    kind = "chat",
    external = false,
    read = "01B",
    latest = "01B",
    hasNew = false,
    muted = false,
    waitingCount = 0,
    mentionCount = 0,
    pinPosition = null,
    lastVisitedAt = null,
  }: SignalFields = {},
): CircleSignal => ({
  membership: {
    id: `membership-${teamId}`,
    role: "member",
    createdAt: 0,
    notificationsMutedAt: null,
    notificationsMutedUntil: null,
    ...readStateOf({ id: `membership-${teamId}`, chatReadEntryId: read }),
  },
  team: {
    id: teamId,
    slug: teamId,
    name: teamId,
    emoji: "",
    visibility: "private",
    external,
    kind,
    ...teamHeadOf({ id: teamId, latestStreamEntryId: latest }),
  },
  teamId,
  joined: true,
  pinPosition,
  muted,
  waitingCount,
  waitingAt: null,
  waitingTitle: null,
  mentionCount,
  mentionAt: null,
  unreadCount: 0,
  hasNew,
  lastActivityAt: null,
  lastVisitedAt,
  joinedAt: 0,
});

const ids = (targets: ReadonlyArray<{ readonly teamId: string }>) =>
  targets.map(({ teamId }) => teamId);

describe("circleChatPreloadCircles", () => {
  it("preloads nothing while circle chat is off", () => {
    expect(circleChatPreloadCircles({ circles: [signal("a")], chatEnabled: false })).toEqual([]);
  });

  it("keeps internal chat circles only, once each", () => {
    const circles = [
      signal("a"),
      signal("posts", { kind: "posts" }),
      signal("external", { external: true }),
      signal("b"),
      signal("a"),
    ];

    expect(ids(circleChatPreloadCircles({ circles, chatEnabled: true }))).toEqual(["a", "b"]);
  });

  it("orders unread first, then needs you, then pinned order, then recent visits", () => {
    const circles = [
      signal("visited-long-ago", { lastVisitedAt: 10 }),
      signal("pinned-second", { pinPosition: "b" }),
      signal("visited-recently", { lastVisitedAt: 50 }),
      signal("needs-you", { waitingCount: 1 }),
      signal("pinned-first", { pinPosition: "a" }),
      signal("unread", { hasNew: true }),
      signal("muted-unread", { hasNew: true, muted: true }),
    ];

    expect(ids(circleChatPreloadCircles({ circles, chatEnabled: true }))).toEqual([
      "unread",
      "needs-you",
      "pinned-first",
      "pinned-second",
      "visited-recently",
      "visited-long-ago",
      "muted-unread",
    ]);
  });
});

describe("circleChatPreloadTargets", () => {
  it("preloads landing pages for unread circles and none for read ones", () => {
    const circles = [
      signal("unread", { read: "01A", latest: "01C", hasNew: true }),
      signal("read", { read: "01C", latest: "01C" }),
    ];
    const targets = circleChatPreloadTargets({ circles, chatEnabled: true });

    expect(
      targets.map(({ teamId, landing, readEntryId }) => [teamId, landing, readEntryId]),
    ).toEqual([
      ["unread", true, "01A"],
      ["read", false, "01C"],
    ]);
  });
});

describe("preloadTargetsKey", () => {
  it("changes when the read position or the landing choice changes", () => {
    const read = circleChatOpenTarget(signal("a"));
    const unread = circleChatOpenTarget(signal("a", { read: "01A", latest: "01C" }));

    expect(preloadTargetsKey([read])).toBe(preloadTargetsKey([{ ...read }]));
    expect(preloadTargetsKey([read])).not.toBe(preloadTargetsKey([unread]));
    expect(preloadTargetsKey([unread])).not.toBe(
      preloadTargetsKey([{ ...unread, landing: false }]),
    );
  });
});

describe("nextHeldTargets", () => {
  const unread = circleChatOpenTarget(signal("a", { read: "01A", latest: "01C" }));
  const held = [unread];
  const read = [circleChatOpenTarget(signal("a", { read: "01C", latest: "01C" }))];

  it("follows new targets while Home is in front", () => {
    expect(nextHeldTargets({ focused: true, held, targets: read })).toBe(read);
  });

  it("keeps the held set when nothing changed", () => {
    expect(nextHeldTargets({ focused: true, held, targets: [{ ...unread }] })).toBe(held);
  });

  it("freezes the held set while a circle is being read away from Home", () => {
    expect(nextHeldTargets({ focused: false, held, targets: read })).toBe(held);
  });
});
