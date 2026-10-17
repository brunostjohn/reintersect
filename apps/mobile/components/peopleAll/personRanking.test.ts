/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { Array, Duration } from "effect";
import { isFaded, PEOPLE_ACTIVE_LIMIT, peopleAllSections, sidebarPeople } from "./personRanking";
import {
  type BuildPersonSignalsOptions,
  buildPersonSignals,
  type PersonInput,
  type PersonMessageInput,
  personSignalContext,
  personSignalOf,
} from "./personSignals";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../packages/effect/src/schema/notificationMute"),
);

const NOW = Date.UTC(2026, 9, 12, 12);
const DAY = Duration.toMillis(Duration.days(1));
const ME = "member-me";

interface PersonOverrides {
  readonly name: string;
  readonly joinedDaysAgo?: number;
  readonly theirsDaysAgo?: number;
  readonly mineDaysAgo?: number;
  readonly unread?: number;
  readonly muted?: boolean;
  readonly pin?: string;
  readonly subtitle?: string;
}

const message = (id: string, daysAgo: number): PersonMessageInput => ({
  id,
  content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: id }] }] },
  kind: "message",
  createdAt: NOW - daysAgo * DAY,
});

const person = ({
  name,
  joinedDaysAgo = 100,
  theirsDaysAgo,
  mineDaysAgo,
  unread = 0,
  muted = false,
  pin,
  subtitle,
}: PersonOverrides): PersonInput => ({
  id: name,
  createdAt: NOW - joinedDaysAgo * DAY,
  subtitle: subtitle ?? null,
  user: { firstName: name, lastName: "Tester", name: null },
  fromConversations: [
    {
      unreadCount: unread,
      markedUnreadAt: null,
      notificationsMutedAt: muted ? NOW - DAY : null,
      notificationsMutedUntil: null,
    },
  ],
  fromChatMessages: theirsDaysAgo === undefined ? null : message(`from-${name}`, theirsDaysAgo),
  toChatMessages: mineDaysAgo === undefined ? null : message(`to-${name}`, mineDaysAgo),
  pinnedBy: pin === undefined ? null : { position: pin },
});

const signalsOf = (
  people: ReadonlyArray<PersonInput>,
  extras: Partial<BuildPersonSignalsOptions<PersonInput>> = {},
) =>
  buildPersonSignals({
    people,
    viewerId: ME,
    pairStates: [],
    promises: [],
    mentions: [],
    coActivity: [],
    now: NOW,
    ...extras,
  });

const ids = (signals: ReadonlyArray<{ readonly personId: string }>) =>
  Array.map(signals, ({ personId }) => personId);

const quietCrowd = (count: number) =>
  Array.makeBy(count, (index) => person({ name: `quiet${index}`, joinedDaysAgo: 200 + index }));

describe("buildPersonSignals", () => {
  it("builds one person from a shared context exactly as it builds the whole list", () => {
    const people = [
      person({ name: "ada", theirsDaysAgo: 3, mineDaysAgo: 1, pin: "a0" }),
      person({ name: "kai", unread: 2, muted: true }),
    ];
    const options = {
      viewerId: ME,
      pairStates: [
        {
          memberAId: "kai",
          memberBId: ME,
          waitingOnMemberIds: [ME],
          waitingSince: NOW - DAY,
          updatedAt: NOW,
        },
      ],
      promises: [],
      mentions: [{ reasonActorId: "ada", reasonAt: NOW - 2 * DAY }],
      coActivity: [],
      now: NOW,
    };
    const context = personSignalContext(options);

    expect(Array.map(people, (input) => personSignalOf(context, input))).toStrictEqual(
      buildPersonSignals({ ...options, people }),
    );
  });

  it("reads the latest message in either direction", () => {
    const [mine, theirs] = signalsOf([
      person({ name: "ada", theirsDaysAgo: 3, mineDaysAgo: 1 }),
      person({ name: "kai", theirsDaysAgo: 1, mineDaysAgo: 3 }),
    ]);

    expect(mine?.lastMessage?.mine).toBe(true);
    expect(mine?.touchedAt).toBe(NOW - DAY);
    expect(theirs?.lastMessage?.mine).toBe(false);
    expect(theirs?.incomingAt).toBe(NOW - DAY);
  });

  it("marks waiting on you only when the pair waits on the viewer", () => {
    const [ada, kai] = signalsOf([person({ name: "ada" }), person({ name: "kai" })], {
      pairStates: [
        {
          memberAId: "ada",
          memberBId: ME,
          waitingOnMemberIds: [ME],
          waitingSince: NOW - DAY,
          updatedAt: NOW,
        },
        {
          memberAId: ME,
          memberBId: "kai",
          waitingOnMemberIds: ["kai"],
          waitingSince: NOW - DAY,
          updatedAt: NOW,
        },
      ],
    });

    expect(ada?.waitingOnYou).toBe(true);
    expect(ada?.waitingAt).toBe(NOW - DAY);
    expect(kai?.waitingOnYou).toBe(false);
  });

  it("treats only my promises due within a day as due, and every promise as a touch", () => {
    const [ada, kai] = signalsOf([person({ name: "ada" }), person({ name: "kai" })], {
      promises: [
        {
          ownerMemberId: ME,
          text: "send the deck",
          dueAt: NOW + DAY / 2,
          createdAt: NOW - 50 * DAY,
          counterparts: [{ memberId: "ada" }],
        },
        {
          ownerMemberId: "kai",
          text: "review the draft",
          dueAt: NOW - DAY,
          createdAt: NOW - 50 * DAY,
          counterparts: [{ memberId: ME }],
        },
      ],
    });

    expect(ada?.duePromise).toEqual({ text: "send the deck", dueAt: NOW + DAY / 2 });
    expect(ada?.touchedAt).toBe(NOW);
    expect(kai?.duePromise).toBeNull();
    expect(kai?.touchedAt).toBe(NOW - DAY);
  });

  it("keeps the latest mention and co-activity per person", () => {
    const [ada] = signalsOf([person({ name: "ada" })], {
      mentions: [
        { reasonActorId: "ada", reasonAt: NOW - 5 * DAY },
        { reasonActorId: "ada", reasonAt: NOW - 2 * DAY },
        { reasonActorId: null, reasonAt: NOW },
      ],
      coActivity: [
        { memberId: "ada", lastMessageAt: NOW - 3 * DAY },
        { memberId: "ada", lastMessageAt: null },
      ],
    });

    expect(ada?.touchedAt).toBe(NOW - 2 * DAY);
    expect(ada?.coActiveAt).toBe(NOW - 3 * DAY);
  });
});

describe("sidebarPeople", () => {
  it("shows everyone in a small workspace without needing DMs", () => {
    const result = sidebarPeople({
      signals: signalsOf([
        person({ name: "ada", joinedDaysAgo: 3 }),
        person({ name: "kai", joinedDaysAgo: 1 }),
        person({ name: "lou", joinedDaysAgo: 2 }),
      ]),
      now: NOW,
      currentPersonId: undefined,
    });

    expect(result.showAll).toBe(true);
    expect(ids(result.active)).toEqual(["kai", "lou", "ada"]);
  });

  it("puts pins first in their own order and keeps them out of Active", () => {
    const result = sidebarPeople({
      signals: signalsOf([
        person({ name: "ada", pin: "a1", unread: 2, theirsDaysAgo: 0 }),
        person({ name: "kai", pin: "a0" }),
        person({ name: "lou", theirsDaysAgo: 1 }),
      ]),
      now: NOW,
      currentPersonId: undefined,
    });

    expect(ids(result.pinned)).toEqual(["kai", "ada"]);
    expect(ids(result.active)).toEqual(["lou"]);
  });

  it("ranks unread, then waiting on you, then promises due, then recent DMs", () => {
    const result = sidebarPeople({
      signals: signalsOf(
        [
          person({ name: "recent", mineDaysAgo: 0 }),
          person({ name: "promise" }),
          person({ name: "waiting" }),
          person({ name: "unread", unread: 1, theirsDaysAgo: 4 }),
          ...quietCrowd(6),
        ],
        {
          pairStates: [
            {
              memberAId: ME,
              memberBId: "waiting",
              waitingOnMemberIds: [ME],
              waitingSince: NOW - DAY,
              updatedAt: NOW,
            },
          ],
          promises: [
            {
              ownerMemberId: ME,
              text: "ship it",
              dueAt: NOW,
              createdAt: NOW - DAY,
              counterparts: [{ memberId: "promise" }],
            },
          ],
        },
      ),
      now: NOW,
      currentPersonId: undefined,
    });

    expect(result.showAll).toBe(false);
    expect(ids(result.active)).toEqual(["unread", "waiting", "promise", "recent"]);
  });

  it("caps Active and fades people untouched for 30 days", () => {
    const signals = signalsOf([
      ...Array.makeBy(PEOPLE_ACTIVE_LIMIT + 2, (index) =>
        person({ name: `dm${index}`, mineDaysAgo: index + 1 }),
      ),
      person({ name: "faded", theirsDaysAgo: 40 }),
      ...quietCrowd(3),
    ]);
    const result = sidebarPeople({ signals, now: NOW, currentPersonId: undefined });
    const faded = signals.find(({ personId }) => personId === "faded");

    expect(ids(result.active)).toEqual(["dm0", "dm1", "dm2", "dm3", "dm4"]);
    expect(faded !== undefined && isFaded(faded, NOW)).toBe(true);
  });

  it("fills Active to three from co-activity, then the newest members, never muted ones", () => {
    const result = sidebarPeople({
      signals: signalsOf(
        [
          person({ name: "talker", mineDaysAgo: 2 }),
          person({ name: "newest", joinedDaysAgo: 1 }),
          person({ name: "muted", joinedDaysAgo: 0, muted: true }),
          person({ name: "coworker" }),
          ...quietCrowd(6),
        ],
        { coActivity: [{ memberId: "coworker", lastMessageAt: NOW - DAY }] },
      ),
      now: NOW,
      currentPersonId: undefined,
    });

    expect(ids(result.active)).toEqual(["talker", "coworker", "newest"]);
  });

  it("carries the person whose DM you're in and flags hidden news", () => {
    const result = sidebarPeople({
      signals: signalsOf([
        ...Array.makeBy(PEOPLE_ACTIVE_LIMIT, (index) =>
          person({ name: `dm${index}`, unread: 1, theirsDaysAgo: index }),
        ),
        person({ name: "hidden", unread: 3, theirsDaysAgo: 9 }),
        person({ name: "current", theirsDaysAgo: 60 }),
        ...quietCrowd(3),
      ]),
      now: NOW,
      currentPersonId: "current",
    });

    expect(ids(result.active)[0]).toBe("current");
    expect(ids(result.active)).not.toContain("hidden");
    expect(result.hiddenHasNew).toBe(true);
  });
});

describe("peopleAllSections", () => {
  it("groups needs you, recent and quiet, and leaves Everyone to the paged list", () => {
    const sections = peopleAllSections({
      signals: signalsOf([
        person({ name: "zed", unread: 2, theirsDaysAgo: 1 }),
        person({ name: "amy", mineDaysAgo: 3 }),
        person({ name: "bob", theirsDaysAgo: 45 }),
        person({ name: "cat", mineDaysAgo: 2, muted: true }),
        person({ name: "dan" }),
      ]),
      now: NOW,
    });

    expect(Array.map(sections, ({ key, signals }) => [key, ids(signals)] as const)).toStrictEqual([
      ["needsYou", ["zed"]],
      ["recent", ["amy"]],
      ["quiet", ["cat", "bob"]],
    ]);
  });

  it("has no sections when you're alone", () => {
    expect(peopleAllSections({ signals: [], now: NOW })).toStrictEqual([]);
  });
});
