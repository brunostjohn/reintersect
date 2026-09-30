import { describe, expect, it } from "vitest";
import { recapMessageKey, recapSegmentKey } from "./recapSources";

describe("list keys", () => {
  it("keys transcript lines by seq and chat lines by id", () => {
    expect(recapSegmentKey({ seq: 42 })).toBe("42");
    expect(recapMessageKey({ id: "message-1" })).toBe("message-1");
  });
});
