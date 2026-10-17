/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { Array } from "effect";
import { buildCircleSignals, type CircleMembershipInput } from "./circleSignals";
import { readStateOf, teamHeadOf } from "./circleStateFixtures";
import { discoverInfoByTeam, discoverOrder, rowLine, searchSignals } from "./circlesAllRows";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../packages/effect/src/schema/circleJoinPolicy"),
);
jest.mock("@reintersect/zero/helpers", () =>
  jest.requireActual("@/components/chat/model/jestMocks").zeroHelpersMock(),
);

const NOW = Date.UTC(2026, 9, 11, 12);

const membership = (
  name: string,
  overrides: Partial<Omit<CircleMembershipInput, "team">> = {},
  description: string | null = null,
): CircleMembershipInput => ({
  id: `tm-${name}`,
  role: "member",
  createdAt: NOW,
  joinedAt: NOW,
  lastVisitedAt: NOW,
  pinPosition: null,
  notificationsMutedAt: null,
  notificationsMutedUntil: null,
  ...readStateOf({ id: `tm-${name}` }),
  ...overrides,
  team: {
    id: name,
    slug: name.toLowerCase().replaceAll(" ", "-"),
    name,
    emoji: "🧪",
    description,
    visibility: "public",
    external: false,
    ...teamHeadOf({ id: name }),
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

describe("rowLine", () => {
  it("names the one conversation waiting on you", () => {
    const [signal] = signalsOf([membership("Launch")], {
      waiting: [{ teamId: "Launch", waitingSince: NOW, card: { titleText: "Pricing" } }],
    });

    expect(signal && rowLine(signal, undefined)).toEqual({
      kind: "waiting",
      title: "Pricing",
      count: 1,
    });
  });

  it("falls back to mentions, then people for peeking circles, then new activity", () => {
    const [mentioned, peeking, busy] = signalsOf(
      [membership("Mentioned"), membership("Peeking", { joinedAt: null }), membership("Busy")],
      {
        mentions: [{ createdAt: NOW, deleteKeys: ["team::Mentioned"] }],
        unreadCounts: { Busy: 3 },
      },
    );
    const discover = { name: "Fabia", others: 2, count: 3, knownCount: 1 };

    expect(mentioned && rowLine(mentioned, undefined)).toEqual({ kind: "mentioned", count: 1 });
    expect(peeking && rowLine(peeking, discover)).toEqual({
      kind: "people",
      name: "Fabia",
      others: 2,
    });
    expect(busy && rowLine(busy, undefined)).toEqual({ kind: "new", count: 3 });
  });

  it("says nothing for a muted circle with news", () => {
    const [muted] = signalsOf([membership("Muted", { notificationsMutedAt: NOW - 1 })], {
      unreadCounts: { Muted: 4 },
    });

    expect(muted && rowLine(muted, undefined)).toEqual({ kind: "none" });
  });
});

describe("discoverInfoByTeam", () => {
  it("counts each person once and leads with someone you know", () => {
    const person = (teamId: string, memberId: string, firstName: string) => ({
      teamId,
      memberId,
      member: { user: { firstName } },
    });
    const infos = discoverInfoByTeam({
      participants: [
        person("podcast", "m-1", "Ada"),
        person("podcast", "m-2", "Fabia"),
        person("podcast", "m-2", "Fabia"),
        person("offsite", "m-3", "Kai"),
      ],
      knownMemberIds: new Set(["m-2"]),
    });

    expect(infos.get("podcast")).toEqual({ name: "Fabia", others: 1, count: 2, knownCount: 1 });
    expect(infos.get("offsite")).toEqual({ name: "Kai", others: 0, count: 1, knownCount: 0 });
  });

  it("ranks discover circles by people you know, then by people", () => {
    const signals = signalsOf([
      membership("Crowded", { joinedAt: null }),
      membership("Friendly", { joinedAt: null }),
      membership("Empty", { joinedAt: null }),
    ]);
    const infos = new Map([
      ["Crowded", { name: "Ada", others: 5, count: 6, knownCount: 0 }],
      ["Friendly", { name: "Fabia", others: 0, count: 1, knownCount: 1 }],
    ]);

    expect(Array.map(Array.sort(signals, discoverOrder(infos)), ({ team }) => team.name)).toEqual([
      "Friendly",
      "Crowded",
      "Empty",
    ]);
  });
});

describe("searchSignals", () => {
  it("matches names, slugs and descriptions", () => {
    const signals = signalsOf([
      membership("Design review"),
      membership("Launch", {}, "Everything about the pricing launch"),
      membership("Hiring"),
    ]);

    expect(Array.map(searchSignals(signals, "design"), ({ team }) => team.name)).toEqual([
      "Design review",
    ]);
    expect(Array.map(searchSignals(signals, "pricing"), ({ team }) => team.name)).toEqual([
      "Launch",
    ]);
    expect(searchSignals(signals, "  ")).toHaveLength(3);
  });
});
