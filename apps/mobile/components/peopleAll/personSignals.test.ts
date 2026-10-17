/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { Duration } from "effect";
import { buildPersonSignals, type PersonConversationInput } from "./personSignals";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../packages/effect/src/schema/notificationMute"),
);

const NOW = Date.UTC(2026, 9, 13, 12);
const HOUR = Duration.toMillis(Duration.hours(1));

const mutedFor = (conversation: Partial<PersonConversationInput>, now = NOW) => {
  const [signal] = buildPersonSignals({
    people: [
      {
        id: "kai",
        createdAt: NOW - 100 * 24 * HOUR,
        user: { firstName: "Kai", lastName: "Tester", name: null },
        fromConversations: [
          {
            unreadCount: 0,
            markedUnreadAt: null,
            notificationsMutedAt: null,
            notificationsMutedUntil: null,
            ...conversation,
          },
        ],
      },
    ],
    viewerId: "member-me",
    pairStates: [],
    promises: [],
    mentions: [],
    coActivity: [],
    now,
  });

  return signal?.muted;
};

describe("person signal mute", () => {
  it("is quiet for an indefinite mute and loud without one", () => {
    expect(mutedFor({ notificationsMutedAt: NOW - HOUR })).toBe(true);
    expect(mutedFor({})).toBe(false);
  });

  it("stays muted until a timed mute ends, then wakes without a write", () => {
    const timed = { notificationsMutedAt: NOW - HOUR, notificationsMutedUntil: NOW + HOUR };

    expect(mutedFor(timed)).toBe(true);
    expect(mutedFor(timed, NOW + HOUR)).toBe(false);
  });
});
