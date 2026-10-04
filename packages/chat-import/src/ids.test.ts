import { describe, expect, it } from "@effect/vitest";
import { archiveMessageId } from "./ids.ts";

describe("archiveMessageId", () => {
  it("keeps the ids of archives imported before the chat import split", () => {
    expect(
      archiveMessageId({
        importId: "imp",
        sourceChannelId: "C1",
        sourceMessageId: "1760000000.000100",
      }),
    ).toBe("sam_20230585b48e6dc55cfdb38fa611702849529fc41beab4986ea5506afdaf2b50");
  });

  it("is deterministic and scoped to the import, channel and message", () => {
    const id = archiveMessageId({ importId: "imp", sourceChannelId: "C1", sourceMessageId: "1.0" });

    expect(id).toMatch(/^sam_[0-9a-f]{64}$/);
    expect(
      archiveMessageId({ importId: "imp", sourceChannelId: "C1", sourceMessageId: "1.0" }),
    ).toBe(id);
    expect(
      archiveMessageId({ importId: "imp", sourceChannelId: "C2", sourceMessageId: "1.0" }),
    ).not.toBe(id);
  });
});
