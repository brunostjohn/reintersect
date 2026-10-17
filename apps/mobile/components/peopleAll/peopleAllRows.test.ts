/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { Array, Duration } from "effect";
import { rowLine, searchPeople } from "./peopleAllRows";
import { buildPersonSignals, type PersonInput, type PersonMessageInput } from "./personSignals";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../packages/effect/src/schema/notificationMute"),
);

const NOW = Date.UTC(2026, 9, 12, 12);
const DAY = Duration.toMillis(Duration.days(1));
const ME = "member-me";

const textMessage = (text: string, daysAgo = 1): PersonMessageInput => ({
  id: `message-${text}`,
  content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] },
  kind: "message",
  createdAt: NOW - daysAgo * DAY,
});

const person = (overrides: Partial<PersonInput> & { readonly id: string }): PersonInput => ({
  createdAt: NOW - 100 * DAY,
  subtitle: null,
  user: { firstName: overrides.id, lastName: "Tester", name: null },
  fromConversations: [],
  fromChatMessages: null,
  toChatMessages: null,
  pinnedBy: null,
  ...overrides,
});

const signalOf = (input: PersonInput, now = NOW) => {
  const [signal] = buildPersonSignals({
    people: [input],
    viewerId: ME,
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
        text: "send the deck",
        dueAt: NOW - DAY,
        createdAt: NOW - 3 * DAY,
        counterparts: [{ memberId: "promised" }],
      },
    ],
    mentions: [],
    coActivity: [],
    now,
  });

  if (signal === undefined) throw new Error("expected a signal");

  return signal;
};

describe("rowLine", () => {
  it("leads with waiting on you and quotes their last line", () => {
    const signal = signalOf(
      person({ id: "waiting", fromChatMessages: textMessage("Can you check this?") }),
    );

    expect(rowLine({ signal, section: "needsYou", now: NOW })).toStrictEqual({
      kind: "waiting",
      snippet: { kind: "text", text: "Can you check this?", mine: false },
    });
  });

  it("names an overdue promise", () => {
    const signal = signalOf(person({ id: "promised" }));

    expect(rowLine({ signal, section: "needsYou", now: NOW })).toStrictEqual({
      kind: "promise",
      text: "send the deck",
      overdue: true,
    });
  });

  it("counts unread messages and prefixes my own last line", () => {
    const unread = signalOf(
      person({
        id: "unread",
        fromConversations: [
          {
            unreadCount: 3,
            markedUnreadAt: null,
            notificationsMutedAt: null,
            notificationsMutedUntil: null,
          },
        ],
        fromChatMessages: textMessage("Ready?"),
      }),
    );
    const mine = signalOf(person({ id: "mine", toChatMessages: textMessage("Sent it", 0) }));

    expect(rowLine({ signal: unread, section: "needsYou", now: NOW })).toMatchObject({
      kind: "unread",
      count: 3,
    });
    expect(rowLine({ signal: mine, section: "recent", now: NOW })).toStrictEqual({
      kind: "message",
      snippet: { kind: "text", text: "Sent it", mine: true },
    });
  });

  it("describes calls and attachments without text", () => {
    const call = signalOf(
      person({
        id: "call",
        fromChatMessages: { id: "call", content: { type: "doc" }, kind: "call", createdAt: NOW },
      }),
    );
    const attachment = signalOf(
      person({
        id: "file",
        toChatMessages: { id: "file", content: { type: "doc" }, kind: "message", createdAt: NOW },
      }),
    );

    expect(rowLine({ signal: call, section: "recent", now: NOW })).toStrictEqual({
      kind: "message",
      snippet: { kind: "call", mine: false },
    });
    expect(rowLine({ signal: attachment, section: "recent", now: NOW })).toStrictEqual({
      kind: "message",
      snippet: { kind: "attachment", mine: true },
    });
  });

  it("shows the title in Everyone, falling back to the last line", () => {
    const titled = signalOf(
      person({ id: "titled", subtitle: "CEO", fromChatMessages: textMessage("hi") }),
    );
    const untitled = signalOf(person({ id: "untitled", fromChatMessages: textMessage("hi") }));
    const stranger = signalOf(person({ id: "stranger" }));

    expect(rowLine({ signal: titled, section: "everyone", now: NOW })).toStrictEqual({
      kind: "title",
      text: "CEO",
    });
    expect(rowLine({ signal: untitled, section: "everyone", now: NOW })).toMatchObject({
      kind: "message",
    });
    expect(rowLine({ signal: stranger, section: "everyone", now: NOW })).toStrictEqual({
      kind: "none",
    });
  });
});

describe("searchPeople", () => {
  it("matches names and titles and returns everyone for an empty query", () => {
    const signals = Array.map(
      [
        person({ id: "fabia", subtitle: "Design lead" }),
        person({ id: "kai", subtitle: "Engineer" }),
      ],
      (input) => signalOf(input),
    );

    expect(Array.map(searchPeople(signals, "fabia"), ({ personId }) => personId)).toEqual([
      "fabia",
    ]);
    expect(Array.map(searchPeople(signals, "engineer"), ({ personId }) => personId)).toEqual([
      "kai",
    ]);
    expect(searchPeople(signals, "  ")).toBe(signals);
  });
});
