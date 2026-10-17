/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { initialChatReadEntryId } from "@reintersect/database/circleChat";
import { deterministicUlid } from "@reintersect/database/ulid";
import { hasUnreadChat } from "./chatUnread";

jest.mock("@reintersect/database/circleChat", () =>
  jest.requireActual("./jestMocks").circleChatReadMarkerMock(),
);

const JOINED_AT = Date.parse("2026-10-13T09:00:00.000Z");

const createUlid = (at: number) => deterministicUlid(at, "chat-unread");

const joinedEmptyCircle = initialChatReadEntryId({ latestStreamEntryId: null, at: JOINED_AT });

describe("hasUnreadChat", () => {
  it("shows unread to a member who joined an empty circle once someone sends a message", () => {
    expect(
      hasUnreadChat({
        latestStreamEntryId: createUlid(JOINED_AT + 60_000),
        chatReadEntryId: joinedEmptyCircle,
      }),
    ).toBe(true);
  });

  it("stays quiet for a member who joined an empty circle until a message arrives", () => {
    expect(hasUnreadChat({ latestStreamEntryId: null, chatReadEntryId: joinedEmptyCircle })).toBe(
      false,
    );
  });

  it("stays quiet for a member who joined after the newest message", () => {
    const latest = createUlid(JOINED_AT - 60_000);
    const joined = initialChatReadEntryId({ latestStreamEntryId: latest, at: JOINED_AT });

    expect(hasUnreadChat({ latestStreamEntryId: latest, chatReadEntryId: joined })).toBe(false);
  });

  it("shows unread once the circle moves past the member's read marker", () => {
    const read = createUlid(JOINED_AT);

    expect(
      hasUnreadChat({ latestStreamEntryId: createUlid(JOINED_AT + 1), chatReadEntryId: read }),
    ).toBe(true);
    expect(hasUnreadChat({ latestStreamEntryId: read, chatReadEntryId: read })).toBe(false);
  });

  it("stays quiet for a membership from before circle chat that has never opened it", () => {
    expect(
      hasUnreadChat({ latestStreamEntryId: createUlid(JOINED_AT), chatReadEntryId: null }),
    ).toBe(false);
    expect(
      hasUnreadChat({ latestStreamEntryId: createUlid(JOINED_AT), chatReadEntryId: undefined }),
    ).toBe(false);
  });
});
