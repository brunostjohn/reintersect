import { describe, expect, it } from "vitest";
import { initialChatReadEntryId } from "#circleChat/readMarker";
import { createUlid, decodeUlidTime, isUlid } from "#ulid";

const JOINED_AT = Date.parse("2026-10-13T09:00:00.000Z");

describe("initialChatReadEntryId", () => {
  it("starts a member at the circle's newest entry when it has one", () => {
    const latest = createUlid(JOINED_AT - 60_000);

    expect(initialChatReadEntryId({ latestStreamEntryId: latest, at: JOINED_AT })).toBe(latest);
  });

  it("starts a member of an empty circle just before anything sent from the moment they join", () => {
    const marker = initialChatReadEntryId({ latestStreamEntryId: null, at: JOINED_AT });

    expect(isUlid(marker)).toBe(true);
    expect(decodeUlidTime(marker)).toBe(JOINED_AT);
    expect(createUlid(JOINED_AT) > marker).toBe(true);
    expect(createUlid(JOINED_AT + 1) > marker).toBe(true);
    expect(createUlid(JOINED_AT - 1) < marker).toBe(true);
  });
});
