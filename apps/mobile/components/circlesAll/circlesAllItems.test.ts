/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { CircleMembershipInput, CircleSignal } from "./circleSignals";
import { Array, Duration } from "effect";
import { circlesAllSections } from "./circleRanking";
import { buildCircleSignals } from "./circleSignals";
import { readStateOf, teamHeadOf } from "./circleStateFixtures";
import { circlesAllItems } from "./circlesAllItems";
import { rowLine } from "./circlesAllRows";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../packages/effect/src/schema/circleJoinPolicy"),
);
jest.mock("@reintersect/zero/helpers", () =>
  jest.requireActual("@/components/chat/model/jestMocks").zeroHelpersMock(),
);

const NOW = Date.UTC(2026, 9, 13, 12);
const DAY = Duration.toMillis(Duration.days(1));

interface MembershipOverrides extends Partial<Omit<CircleMembershipInput, "team">> {
  readonly name: string;
  readonly visibility?: "public" | "private";
}

const membership = ({
  name,
  visibility = "private",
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
  ...readStateOf({ id: `tm-${name}` }),
  ...overrides,
  team: {
    id: name,
    slug: name,
    name,
    emoji: "🧪",
    visibility,
    joinPolicy: "open",
    external: false,
    kind: "chat",
    ...teamHeadOf({ id: name }),
    messageBoardActivity: null,
  },
});

const signalsOf = (memberships: ReadonlyArray<CircleMembershipInput>) =>
  buildCircleSignals({
    memberships,
    waiting: [{ teamId: "launch", waitingSince: NOW - DAY, card: { titleText: "Pricing" } }],
    mentions: [],
    unreadCounts: {},
    chatEnabled: true,
    now: NOW,
  });

const signals = signalsOf([
  membership({ name: "launch" }),
  membership({ name: "design" }),
  membership({ name: "old", lastVisitedAt: NOW - 90 * DAY, joinedAt: NOW - 90 * DAY }),
]);

const sections = circlesAllSections({ signals, now: NOW, externalOnly: false });

const noDiscover = { shown: false, failed: false, count: null, expanded: false, entries: [] };

const discoverEntry = (signal: CircleSignal) => ({ signal, line: rowLine(signal, undefined) });

const keys = (items: ReturnType<typeof circlesAllItems>) => Array.map(items, ({ key }) => key);

describe("circlesAllItems", () => {
  it("lists every section as a header followed by its circles", () => {
    const items = circlesAllItems({ sections, quietExpanded: true, discover: noDiscover });

    expect(keys(items)).toEqual([
      "header:needsYou",
      "needsYou:launch",
      "header:active",
      "active:design",
      "header:quiet",
      "quiet:old",
    ]);
  });

  it("keeps quiet circles behind their header while collapsed", () => {
    const items = circlesAllItems({ sections, quietExpanded: false, discover: noDiscover });
    const quiet = items.find(({ key }) => key === "header:quiet");

    expect(keys(items)).not.toContain("quiet:old");
    expect(quiet).toMatchObject({ count: "1", quiet: { expanded: false, count: 1 } });
  });

  it("puts the waiting reason on the row", () => {
    const items = circlesAllItems({ sections, quietExpanded: false, discover: noDiscover });
    const launch = items.find(({ key }) => key === "needsYou:launch");

    expect(launch).toMatchObject({
      entry: { line: { kind: "waiting", title: "Pricing", count: 1 } },
    });
  });

  it("appends discover rows after the member sections", () => {
    const [peek] = signalsOf([membership({ name: "guild", visibility: "public", joinedAt: null })]);
    const items = circlesAllItems({
      sections,
      quietExpanded: false,
      discover: {
        shown: true,
        failed: false,
        count: "1",
        expanded: false,
        entries: [discoverEntry(peek)],
      },
    });

    expect(keys(items).slice(-2)).toEqual(["header:discover", "discover:guild"]);
  });

  it("previews five discover rows, then shows them all once expanded", () => {
    const peeks = signalsOf(
      Array.map(["a", "b", "c", "d", "e", "f", "g"], (name) =>
        membership({ name, visibility: "public", joinedAt: null }),
      ),
    );
    const discover = {
      shown: true,
      failed: false,
      count: "7",
      expanded: false,
      entries: Array.map(peeks, discoverEntry),
    };
    const preview = circlesAllItems({ sections: [], quietExpanded: false, discover });
    const expanded = circlesAllItems({
      sections: [],
      quietExpanded: false,
      discover: { ...discover, expanded: true },
    });

    expect(keys(preview)).toEqual([
      "header:discover",
      "discover:a",
      "discover:b",
      "discover:c",
      "discover:d",
      "discover:e",
      "discover:more",
    ]);
    expect(keys(expanded)).toHaveLength(8);
    expect(keys(expanded)).not.toContain("discover:more");
  });

  it("shows the failure in place of discover rows when nothing loaded", () => {
    const items = circlesAllItems({
      sections: [],
      quietExpanded: false,
      discover: { shown: true, failed: true, count: null, expanded: false, entries: [] },
    });

    expect(keys(items)).toEqual(["header:discover", "discover:failed"]);
  });

  it("leaves discover out when there is nothing to show", () => {
    const items = circlesAllItems({ sections: [], quietExpanded: false, discover: noDiscover });

    expect(items).toEqual([]);
  });
});
