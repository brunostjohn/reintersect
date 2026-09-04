import { describe, expect, it } from "vitest";
import { messagesShareGroup } from "./messageGrouping";

const EARLIER_CREATED_AT = new Date("2026-07-17T12:00:00.000Z").getTime();

const message = (createdAt: number, fromMemberId = "member-1") => ({
  createdAt,
  fromMemberId,
});

describe("messagesShareGroup", () => {
  it.each([30_000, 120_000, 300_000])("groups same-sender messages %i ms apart", (elapsed) => {
    expect(
      messagesShareGroup({
        earlierMessage: message(EARLIER_CREATED_AT),
        laterMessage: message(EARLIER_CREATED_AT + elapsed),
      }),
    ).toBe(true);
  });

  it("separates same-sender messages more than five minutes apart", () => {
    expect(
      messagesShareGroup({
        earlierMessage: message(EARLIER_CREATED_AT),
        laterMessage: message(EARLIER_CREATED_AT + 300_001),
      }),
    ).toBe(false);
  });

  it("separates messages from the same sender on different days", () => {
    expect(
      messagesShareGroup({
        earlierMessage: message(EARLIER_CREATED_AT),
        laterMessage: message(new Date("2026-07-26T12:00:00.000Z").getTime()),
      }),
    ).toBe(false);
  });

  it("separates messages from different senders", () => {
    expect(
      messagesShareGroup({
        earlierMessage: message(EARLIER_CREATED_AT),
        laterMessage: message(EARLIER_CREATED_AT + 1000, "member-2"),
      }),
    ).toBe(false);
  });

  it("rejects messages passed in reverse chronological order", () => {
    expect(
      messagesShareGroup({
        earlierMessage: message(EARLIER_CREATED_AT + 1000),
        laterMessage: message(EARLIER_CREATED_AT),
      }),
    ).toBe(false);
  });
});
