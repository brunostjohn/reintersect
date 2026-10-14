import { describe, expect, it } from "@effect/vitest";
import { decodeUlidTime } from "@reintersect/database/ulid";
import { manifestKey, partKey, runPrefix, ulidAt } from "./layout.ts";

describe("structuring export layout", () => {
  it("lays out a run's parts and manifest under the feed and workspace", () => {
    const prefix = runPrefix({
      feed: "card-tasks",
      workspace: "abc123",
      run: "01K7AAAAAAAAAAAAAAAAAAAAAA",
    });

    expect(partKey(prefix, 7)).toBe(
      "v1/card-tasks/ws=abc123/run=01K7AAAAAAAAAAAAAAAAAAAAAA/part-0007.jsonl.gz",
    );
    expect(manifestKey(prefix)).toBe(
      "v1/card-tasks/ws=abc123/run=01K7AAAAAAAAAAAAAAAAAAAAAA/manifest.json",
    );
  });

  it("turns a time into the smallest ULID at that millisecond", () => {
    const at = Date.parse("2026-10-10T06:00:00.000Z");

    expect(decodeUlidTime(ulidAt(at))).toBe(at);
    expect(ulidAt(at).endsWith("0".repeat(16))).toBe(true);
  });
});
