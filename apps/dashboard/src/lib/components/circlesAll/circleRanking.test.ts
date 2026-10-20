import { Array, Duration, Order } from "effect";
import { describe, expect, it } from "vitest";
import { readStateFixture, teamHeadFixture } from "$lib/story/turnStateFixtures";
import {
  CIRCLE_ACTIVE_LIMIT,
  CIRCLE_EXTERNAL_LIMIT,
  circlesAllSections,
  isFaded,
  joinedNothing,
  peeksNeedingYou,
  sidebarCircles,
  sidebarExternal,
  sidebarPeeks,
} from "./circleRanking";
import { buildCircleSignals, type CircleMembershipInput, mentionedTeamIds } from "./circleSignals";

const NOW = Date.UTC(2026, 9, 11, 12);
const DAY = Duration.toMillis(Duration.days(1));

interface MembershipOverrides
  extends Partial<Omit<CircleMembershipInput, "team" | "readState" | "head">> {
  readonly name: string;
  readonly external?: boolean;
  readonly visibility?: "public" | "private";
  readonly joinPolicy?: "open" | "default" | "everyone";
  readonly chatReadEntryId?: string | null;
  readonly lastSeenActivityId?: string | null;
  readonly latestStreamEntryId?: string | null;
}

const membership = ({
  name,
  external = false,
  visibility = "private",
  joinPolicy = "open",
  chatReadEntryId = null,
  lastSeenActivityId = null,
  latestStreamEntryId = null,
  ...overrides
}: MembershipOverrides): CircleMembershipInput => ({
  id: `tm-${name}`,
  role: "member",
  createdAt: NOW - 100 * DAY,
  joinedAt: NOW - 100 * DAY,
  lastVisitedAt: NOW - DAY,
  pinPosition: null,
  notificationsMutedAt: null,
  notificationsMutedUntil: null,
  ...readStateFixture({ id: `tm-${name}`, chatReadEntryId, lastSeenActivityId }),
  ...overrides,
  team: {
    id: name,
    slug: name,
    name,
    emoji: "🧪",
    visibility,
    joinPolicy,
    external,
    kind: "chat",
    ...teamHeadFixture({ id: name, latestStreamEntryId }),
    messageBoardActivity: null,
  },
});

const signalsOf = (
  memberships: ReadonlyArray<CircleMembershipInput>,
  extras: Partial<Parameters<typeof buildCircleSignals>[0]> = {},
) =>
  buildCircleSignals({
    memberships,
    waiting: [],
    mentions: [],
    unreadCounts: {},
    chatEnabled: true,
    now: NOW,
    ...extras,
  });

const names = (signals: ReadonlyArray<{ readonly team: { readonly name: string } }>) =>
  Array.map(signals, ({ team }) => team.name);

describe("buildCircleSignals", () => {
  it("attaches waiting, mentions and unread to their circles", () => {
    const [signal] = signalsOf([membership({ name: "launch" })], {
      waiting: [
        { teamId: "launch", waitingSince: NOW - 2 * DAY, card: { titleText: "Old" } },
        { teamId: "launch", waitingSince: NOW - DAY, card: { titleText: "Pricing" } },
      ],
      mentions: [{ createdAt: NOW - 3 * DAY, deleteKeys: ["team::launch", "post::p1"] }],
      unreadCounts: { launch: 2 },
    });

    expect(signal).toMatchObject({
      waitingCount: 2,
      waitingAt: NOW - DAY,
      waitingTitle: "Pricing",
      mentionCount: 1,
      mentionAt: NOW - 3 * DAY,
      unreadCount: 2,
      hasNew: true,
      joined: true,
    });
  });

  it("reads only team keys from mention notifications", () => {
    expect(mentionedTeamIds({ deleteKeys: ["post::a", "team::b", "reply::c"] })).toEqual(["b"]);
  });

  it("treats an active timed mute as muted and an expired one as not", () => {
    const [muted, expired] = signalsOf([
      membership({
        name: "a",
        notificationsMutedAt: NOW - DAY,
        notificationsMutedUntil: NOW + DAY,
      }),
      membership({ name: "b", notificationsMutedAt: NOW - DAY, notificationsMutedUntil: NOW - 1 }),
    ]);

    expect(muted?.muted).toBe(true);
    expect(expired?.muted).toBe(false);
  });
});

describe("chat news", () => {
  const withStream = (name: string, overrides: Omit<MembershipOverrides, "name">) =>
    membership({ name, latestStreamEntryId: "01JA0000000000000000000009", ...overrides });
  const BEHIND = { chatReadEntryId: "01JA0000000000000000000001" };

  it("counts chat news only once a read marker exists", () => {
    const [behind, untracked] = signalsOf([
      withStream("behind", BEHIND),
      withStream("untracked", { chatReadEntryId: null }),
    ]);

    expect(behind?.hasNew).toBe(true);
    expect(untracked?.hasNew).toBe(false);
  });

  it("reads the legacy marker and stream head while their side rows are missing", () => {
    const base = withStream("legacy", {});
    const [legacy] = signalsOf([
      {
        ...base,
        readState: null,
        legacyChatReadEntryId: "01JA0000000000000000000001",
        team: base.team && {
          ...base.team,
          head: null,
          legacyLatestStreamEntryId: "01JA0000000000000000000009",
        },
      },
    ]);

    expect(legacy?.hasNew).toBe(true);
  });

  it("ignores the chat marker while circle chat is off", () => {
    const [behind] = signalsOf([withStream("behind", BEHIND)], { chatEnabled: false });

    expect(behind?.hasNew).toBe(false);
  });

  it("ignores the chat marker in a circle switched to conversations only", () => {
    const chat = withStream("posts", BEHIND);
    const [switched] = signalsOf([{ ...chat, team: chat.team && { ...chat.team, kind: "posts" } }]);

    expect(switched?.hasNew).toBe(false);
  });

  it("keeps board activity news while circle chat is off, until the circle is visited", () => {
    const withBoard = (name: string, lastSeenActivityId: string | null) => {
      const base = withStream(name, { ...BEHIND, lastSeenActivityId });

      return {
        ...base,
        team: base.team && {
          ...base.team,
          messageBoardActivity: { id: "01JA0000000000000000000005" },
        },
      };
    };
    const [unseen, visited] = signalsOf(
      [withBoard("unseen", null), withBoard("visited", "01JA0000000000000000000005")],
      { chatEnabled: false },
    );

    expect(unseen?.hasNew).toBe(true);
    expect(visited?.hasNew).toBe(false);
  });

  it("reads a chat circle's news from the chat alone, not from conversations Reintersect derived", () => {
    const derived = withStream("caught-up", {
      chatReadEntryId: "01JA0000000000000000000009",
      lastSeenActivityId: null,
    });
    const [caughtUp] = signalsOf([
      {
        ...derived,
        team: derived.team && {
          ...derived.team,
          messageBoardActivity: { id: "01JA0000000000000000000005" },
        },
      },
    ]);

    expect(caughtUp?.hasNew).toBe(false);
  });
});

describe("sidebarCircles", () => {
  it("shows every circle when they all fit", () => {
    const result = sidebarCircles({
      signals: signalsOf([
        membership({ name: "a" }),
        membership({ name: "b", lastVisitedAt: NOW - 90 * DAY }),
      ]),
      now: NOW,
      currentTeamId: undefined,
      activeHidden: false,
    });

    expect(names(result.active)).toEqual(["a", "b"]);
  });

  it("ranks by recent activity regardless of waiting, mentions, or visits", () => {
    const memberships = [
      ...Array.makeBy(10, (index) =>
        membership({ name: `visit-${index}`, lastVisitedAt: NOW - (10 - index) * DAY }),
      ),
      membership({ name: "mentioned", lastVisitedAt: NOW - 20 * DAY }),
      membership({ name: "waiting", lastVisitedAt: NOW - 25 * DAY }),
    ];
    const result = sidebarCircles({
      signals: signalsOf(memberships, {
        waiting: [{ teamId: "waiting", waitingSince: NOW - DAY, card: null }],
        mentions: [{ createdAt: NOW - DAY, deleteKeys: ["team::mentioned"] }],
      }).map((signal, index) => ({ ...signal, lastActivityAt: NOW - index * DAY })),
      now: NOW,
      currentTeamId: undefined,
      activeHidden: false,
    });

    expect(names(result.active)).toEqual([
      "visit-0",
      "visit-1",
      "visit-2",
      "visit-3",
      "visit-4",
      "visit-5",
      "visit-6",
      "visit-7",
      "visit-8",
    ]);
    expect(result.active).toHaveLength(CIRCLE_ACTIVE_LIMIT);
  });

  it("keeps internal pins in their order and external pins out of Circles", () => {
    const result = sidebarCircles({
      signals: signalsOf([
        membership({ name: "second", pinPosition: "a1" }),
        membership({ name: "first", pinPosition: "a0" }),
        membership({ name: "partner", pinPosition: "a2", external: true }),
        membership({ name: "loose" }),
      ]),
      now: NOW,
      currentTeamId: undefined,
      activeHidden: false,
    });

    expect(names(result.pinned)).toEqual(["first", "second"]);
    expect(names(result.active)).toEqual(["loose"]);
  });

  it("keeps muted circles out of overflow and flags hidden activity", () => {
    const memberships = [
      ...Array.makeBy(CIRCLE_ACTIVE_LIMIT, (index) => membership({ name: `fresh-${index}` })),
      membership({ name: "stale", lastVisitedAt: NOW - 40 * DAY }),
      membership({ name: "muted", notificationsMutedAt: NOW - DAY }),
    ];
    const signals = Array.map(signalsOf(memberships), (signal) =>
      signal.team.name === "stale" ? { ...signal, hasNew: true } : signal,
    );
    const result = sidebarCircles({
      signals,
      now: NOW,
      currentTeamId: undefined,
      activeHidden: false,
    });

    expect(names(result.active)).not.toContain("stale");
    expect(names(result.active)).not.toContain("muted");
    expect(result.active).toHaveLength(CIRCLE_ACTIVE_LIMIT);
    expect(result.hiddenHasNew).toBe(true);
  });

  it("does not promote an old circle just because it has a mention", () => {
    const memberships = [
      ...Array.makeBy(CIRCLE_ACTIVE_LIMIT, (index) => membership({ name: `fresh-${index}` })),
      membership({ name: "stale", lastVisitedAt: NOW - 40 * DAY }),
    ];
    const result = sidebarCircles({
      signals: signalsOf(memberships, {
        mentions: [{ createdAt: NOW - DAY, deleteKeys: ["team::stale"] }],
      }),
      now: NOW,
      currentTeamId: undefined,
      activeHidden: false,
    });

    expect(names(result.active)).not.toContain("stale");
  });

  it("carries the circle you're in, even with Active hidden", () => {
    const memberships = Array.makeBy(CIRCLE_ACTIVE_LIMIT + 1, (index) =>
      membership({ name: `circle-${index}`, lastVisitedAt: NOW - (index + 1) * DAY }),
    );
    const shown = sidebarCircles({
      signals: signalsOf(memberships),
      now: NOW,
      currentTeamId: "circle-9",
      activeHidden: false,
    });
    const hidden = sidebarCircles({
      signals: signalsOf(memberships),
      now: NOW,
      currentTeamId: "circle-9",
      activeHidden: true,
    });

    expect(names(shown.active)[0]).toBe("circle-9");
    expect(shown.active).toHaveLength(CIRCLE_ACTIVE_LIMIT + 1);
    expect(names(hidden.active)).toEqual(["circle-9"]);
  });

  it("leaves peeking public circles out unless they need you", () => {
    const signals = Array.map(
      signalsOf([
        membership({ name: "joined" }),
        membership({ name: "peeking", visibility: "public", joinedAt: null }),
      ]),
      (signal) => ({ ...signal, hasNew: signal.team.name === "peeking" }),
    );
    const result = sidebarCircles({
      signals,
      now: NOW,
      currentTeamId: undefined,
      activeHidden: false,
    });

    expect(names(result.active)).toEqual(["joined"]);
    expect(result.hiddenHasNew).toBe(false);
  });
});

describe("isFaded", () => {
  it("counts a never-visited circle from the day you joined", () => {
    const [recent, old] = signalsOf([
      membership({ name: "recent", lastVisitedAt: null, joinedAt: NOW - 10 * DAY }),
      membership({ name: "old", lastVisitedAt: null, joinedAt: NOW - 40 * DAY }),
    ]);

    expect(recent && isFaded(recent, NOW)).toBe(false);
    expect(old && isFaded(old, NOW)).toBe(true);
  });
});

describe("sidebarExternal", () => {
  it("keeps both active limits independent with pins in both groups", () => {
    const signals = signalsOf([
      ...Array.makeBy(CIRCLE_ACTIVE_LIMIT + 1, (index) =>
        membership({ name: `internal-${index}` }),
      ),
      ...Array.makeBy(CIRCLE_EXTERNAL_LIMIT + 1, (index) =>
        membership({ name: `external-${index}`, external: true }),
      ),
      membership({ name: "internal-pin", pinPosition: "a0" }),
      membership({ name: "external-pin", pinPosition: "a0", external: true }),
    ]);
    const internal = sidebarCircles({
      signals,
      now: NOW,
      currentTeamId: undefined,
      activeHidden: false,
    });
    const external = sidebarExternal({ signals, currentTeamId: undefined });

    expect(internal.active).toHaveLength(CIRCLE_ACTIVE_LIMIT);
    expect(internal.active.every((signal) => !signal.team.external)).toBe(true);
    expect(names(internal.pinned)).toEqual(["internal-pin"]);
    expect(external.top).toHaveLength(CIRCLE_EXTERNAL_LIMIT);
    expect(external.top.every((signal) => signal.team.external)).toBe(true);
    expect(names(external.pinned)).toEqual(["external-pin"]);
    expect(external.seeAll).toBe(true);
  });

  const externalSignals = (count: number) =>
    Array.map(
      signalsOf(
        Array.makeBy(count, (index) => membership({ name: `ext-${index}`, external: true })),
      ),
      (signal, index) => ({
        ...signal,
        lastActivityAt: NOW - index * DAY,
        hasNew: index === count - 1,
      }),
    );

  it("keeps external pins in order outside the seven active-circle limit", () => {
    const result = sidebarExternal({
      signals: [
        ...externalSignals(CIRCLE_EXTERNAL_LIMIT),
        ...signalsOf([
          membership({ name: "second", pinPosition: "a1", external: true }),
          membership({ name: "first", pinPosition: "a0", external: true }),
          membership({ name: "internal", pinPosition: "a2" }),
        ]),
      ],
      currentTeamId: "first",
    });

    expect(names(result.pinned)).toEqual(["first", "second"]);
    expect(names(result.top)).toEqual([
      "ext-0",
      "ext-1",
      "ext-2",
      "ext-3",
      "ext-4",
      "ext-5",
      "ext-6",
    ]);
    expect(result.seeAll).toBe(false);
    expect(result.hiddenHasNew).toBe(false);
  });

  it("shows every external pin even when pins exceed the active-circle limit", () => {
    const result = sidebarExternal({
      signals: signalsOf(
        Array.makeBy(CIRCLE_EXTERNAL_LIMIT + 1, (index) =>
          membership({ name: `pin-${index}`, pinPosition: `a${index}`, external: true }),
        ),
      ),
      currentTeamId: undefined,
    });

    expect(result.pinned).toHaveLength(CIRCLE_EXTERNAL_LIMIT + 1);
    expect(result.top).toEqual([]);
    expect(result.seeAll).toBe(false);
  });

  it("shows all seven external circles without See all", () => {
    const result = sidebarExternal({
      signals: externalSignals(CIRCLE_EXTERNAL_LIMIT),
      currentTeamId: undefined,
    });

    expect(names(result.top)).toEqual([
      "ext-0",
      "ext-1",
      "ext-2",
      "ext-3",
      "ext-4",
      "ext-5",
      "ext-6",
    ]);
    expect(result.top).toHaveLength(CIRCLE_EXTERNAL_LIMIT);
    expect(result.seeAll).toBe(false);
    expect(result.hiddenHasNew).toBe(false);
  });

  it("shows See all when eight external circles exceed the limit", () => {
    const result = sidebarExternal({
      signals: externalSignals(CIRCLE_EXTERNAL_LIMIT + 1),
      currentTeamId: undefined,
    });

    expect(names(result.top)).toEqual([
      "ext-0",
      "ext-1",
      "ext-2",
      "ext-3",
      "ext-4",
      "ext-5",
      "ext-6",
    ]);
    expect(result.seeAll).toBe(true);
    expect(result.hiddenHasNew).toBe(true);
  });

  it("carries the current eighth circle and removes See all", () => {
    const result = sidebarExternal({
      signals: externalSignals(CIRCLE_EXTERNAL_LIMIT + 1),
      currentTeamId: "ext-7",
    });

    expect(names(result.top)).toEqual([
      "ext-7",
      "ext-0",
      "ext-1",
      "ext-2",
      "ext-3",
      "ext-4",
      "ext-5",
      "ext-6",
    ]);
    expect(result.seeAll).toBe(false);
    expect(result.hiddenHasNew).toBe(false);
  });
});

describe("circlesAllSections", () => {
  it("places every circle in one section, in order, and leaves Discover to its paged list", () => {
    const signals = signalsOf(
      [
        membership({ name: "waiting" }),
        membership({ name: "active" }),
        membership({ name: "quiet", lastVisitedAt: NOW - 40 * DAY }),
        membership({ name: "partner", external: true }),
        membership({ name: "open", visibility: "public", joinedAt: null }),
      ],
      { waiting: [{ teamId: "waiting", waitingSince: NOW, card: null }] },
    );
    const sections = circlesAllSections({ signals, now: NOW, externalOnly: false });

    expect(Array.map(sections, ({ key, signals: rows }) => [key, names(rows)])).toEqual([
      ["needsYou", ["waiting"]],
      ["active", ["active"]],
      ["quiet", ["quiet"]],
      ["external", ["partner"]],
    ]);
  });

  it("names the open circles that need you so Discover can leave them to Needs you", () => {
    const signals = signalsOf(
      [
        membership({ name: "open-waiting", visibility: "public", joinedAt: null }),
        membership({ name: "open-mentioned", visibility: "public", joinedAt: null }),
        membership({
          name: "open-muted",
          visibility: "public",
          joinedAt: null,
          notificationsMutedAt: NOW - DAY,
        }),
        membership({ name: "open-quiet", visibility: "public", joinedAt: null }),
        membership({ name: "joined-waiting", visibility: "public" }),
      ],
      {
        waiting: [
          { teamId: "open-waiting", waitingSince: NOW, card: null },
          { teamId: "open-muted", waitingSince: NOW, card: null },
          { teamId: "joined-waiting", waitingSince: NOW, card: null },
        ],
        mentions: [{ createdAt: NOW, deleteKeys: ["team::open-mentioned"] }],
      },
    );

    expect(peeksNeedingYou(signals)).toEqual(["open-mentioned", "open-waiting"]);
  });

  it("shows only external circles, waiting ones included, for the external filter", () => {
    const signals = signalsOf(
      [membership({ name: "partner", external: true }), membership({ name: "internal" })],
      { waiting: [{ teamId: "partner", waitingSince: NOW, card: null }] },
    );
    const sections = circlesAllSections({ signals, now: NOW, externalOnly: true });

    expect(Array.map(sections, ({ key, signals: rows }) => [key, names(rows)])).toEqual([
      ["external", ["partner"]],
    ]);
  });
});

describe("sidebarPeeks", () => {
  const byName = Order.mapInput(Order.string, ({ team }: { team: { name: string } }) => team.name);

  it("knows when a member has joined nothing", () => {
    const peeking = signalsOf([
      membership({ name: "open", visibility: "public", joinedAt: null }),
      membership({ name: "partner", external: true, pinPosition: "a0" }),
    ]);
    const joinedOne = signalsOf([
      membership({ name: "open", visibility: "public", joinedAt: null }),
      membership({ name: "mine" }),
    ]);
    const pinnedOne = signalsOf([
      membership({ name: "open", visibility: "public", joinedAt: null, pinPosition: "a0" }),
    ]);
    const everyoneOnly = signalsOf([
      membership({ name: "general", visibility: "public", joinPolicy: "everyone" }),
      membership({ name: "open", visibility: "public", joinedAt: null }),
    ]);

    expect(joinedNothing(peeking)).toBe(true);
    expect(joinedNothing(everyoneOnly)).toBe(true);
    expect(joinedNothing(joinedOne)).toBe(false);
    expect(joinedNothing(pinnedOne)).toBe(false);
  });

  it("lists up to nine open circles, what needs you first, then the given order", () => {
    const signals = signalsOf(
      Array.makeBy(CIRCLE_ACTIVE_LIMIT, (index) =>
        membership({ name: `open-${index}`, visibility: "public", joinedAt: null }),
      ),
      { mentions: [{ createdAt: NOW, deleteKeys: ["team::open-6"] }] },
    );
    const peeks = sidebarPeeks({ signals, currentTeamId: undefined, order: byName });

    expect(names(peeks)).toEqual([
      "open-6",
      "open-0",
      "open-1",
      "open-2",
      "open-3",
      "open-4",
      "open-5",
      "open-7",
      "open-8",
    ]);
  });

  it("carries the open circle you're reading", () => {
    const signals = signalsOf(
      Array.makeBy(CIRCLE_ACTIVE_LIMIT + 1, (index) =>
        membership({ name: `open-${index}`, visibility: "public", joinedAt: null }),
      ),
    );
    const peeks = sidebarPeeks({ signals, currentTeamId: "open-9", order: byName });

    expect(names(peeks)[0]).toBe("open-9");
    expect(peeks).toHaveLength(CIRCLE_ACTIVE_LIMIT + 1);
  });
});
