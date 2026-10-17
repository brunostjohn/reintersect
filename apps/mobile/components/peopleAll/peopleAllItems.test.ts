/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { PersonInput } from "./personSignals";
import { Array, Duration } from "effect";
import { peopleAllItems } from "./peopleAllItems";
import { peopleAllSections } from "./personRanking";
import { buildPersonSignals } from "./personSignals";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../packages/effect/src/schema/notificationMute"),
);

const NOW = Date.UTC(2026, 9, 13, 12);
const DAY = Duration.toMillis(Duration.days(1));

interface PersonOverrides {
  readonly name: string;
  readonly theirsDaysAgo?: number;
  readonly unread?: number;
  readonly subtitle?: string;
}

const person = ({ name, theirsDaysAgo, unread = 0, subtitle }: PersonOverrides): PersonInput => ({
  id: name,
  createdAt: NOW - 100 * DAY,
  subtitle: subtitle ?? null,
  user: { firstName: name, lastName: "Tester", name: null },
  fromConversations: [
    {
      unreadCount: unread,
      markedUnreadAt: null,
      notificationsMutedAt: null,
      notificationsMutedUntil: null,
    },
  ],
  fromChatMessages:
    theirsDaysAgo === undefined
      ? null
      : {
          id: `from-${name}`,
          content: {
            type: "doc",
            content: [{ type: "paragraph", content: [{ type: "text", text: `hi from ${name}` }] }],
          },
          kind: "message",
          createdAt: NOW - theirsDaysAgo * DAY,
        },
  toChatMessages: null,
  pinnedBy: null,
});

const signalsOf = (people: ReadonlyArray<PersonInput>) =>
  buildPersonSignals({
    people,
    viewerId: "member-me",
    pairStates: [],
    promises: [],
    mentions: [],
    coActivity: [],
    now: NOW,
  });

const signals = signalsOf([
  person({ name: "ada", theirsDaysAgo: 1, unread: 2 }),
  person({ name: "bo", theirsDaysAgo: 2 }),
  person({ name: "cy", theirsDaysAgo: 60 }),
]);

const sections = peopleAllSections({ signals, now: NOW });

const everyone = {
  heading: true,
  count: "5",
  failed: false,
  empty: false,
  slots: [
    ...Array.map(
      [...signals, ...signalsOf([person({ name: "di", subtitle: "Design lead" })])],
      (signal) => ({ id: signal.personId, signal }),
    ),
    { id: "nameless", signal: null },
  ],
};

const keys = (items: ReturnType<typeof peopleAllItems>) => Array.map(items, ({ key }) => key);

describe("peopleAllItems", () => {
  it("lists history sections, then everyone", () => {
    const items = peopleAllItems({ sections, quietExpanded: true, now: NOW, everyone });

    expect(keys(items)).toEqual([
      "header:needsYou",
      "needsYou:ada",
      "header:recent",
      "recent:bo",
      "header:quiet",
      "quiet:cy",
      "header:everyone",
      "everyone:ada",
      "everyone:bo",
      "everyone:cy",
      "everyone:di",
      "everyone:nameless",
    ]);
  });

  it("holds a placeholder row for members without a user", () => {
    const items = peopleAllItems({ sections, quietExpanded: false, now: NOW, everyone });

    expect(items.at(-1)).toEqual({ kind: "placeholder", key: "everyone:nameless" });
  });

  it("collapses quiet people behind a count", () => {
    const items = peopleAllItems({ sections, quietExpanded: false, now: NOW, everyone });
    const quiet = items.find(({ key }) => key === "header:quiet");

    expect(keys(items)).not.toContain("quiet:cy");
    expect(quiet).toMatchObject({ quiet: { expanded: false, count: 1 } });
  });

  it("gives each section its own reason line", () => {
    const items = peopleAllItems({ sections, quietExpanded: false, now: NOW, everyone });

    expect(items.find(({ key }) => key === "needsYou:ada")).toMatchObject({
      entry: { line: { kind: "unread", count: 2 } },
    });
    expect(items.find(({ key }) => key === "everyone:di")).toMatchObject({
      entry: { line: { kind: "title", text: "Design lead" } },
    });
  });

  it("says nothing matched when the search empties every section", () => {
    const items = peopleAllItems({
      sections: [],
      quietExpanded: false,
      now: NOW,
      everyone: { heading: false, count: null, failed: false, empty: true, slots: [] },
    });

    expect(keys(items)).toEqual(["noResults"]);
  });

  it("shows the failure under the everyone heading", () => {
    const items = peopleAllItems({
      sections: [],
      quietExpanded: false,
      now: NOW,
      everyone: { heading: true, count: null, failed: true, empty: false, slots: [] },
    });

    expect(keys(items)).toEqual(["header:everyone", "everyone:failed"]);
  });
});
