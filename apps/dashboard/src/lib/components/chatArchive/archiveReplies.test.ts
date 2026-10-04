import { createHash } from "node:crypto";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { archiveMessageId, replySnippet } from "./archiveReplies";

describe("archiveMessageId", () => {
  it("derives the same id the import writes for an archive message", async () => {
    const source = {
      importId: "import-discord",
      sourceChannelId: "1180000000000000101",
      sourceMessageId: "1290000000000000001",
    };
    const expected = `sam_${createHash("sha256")
      .update(`${source.importId}/${source.sourceChannelId}/${source.sourceMessageId}`)
      .digest("hex")}`;

    await expect(Effect.runPromise(archiveMessageId(source))).resolves.toBe(expected);
  });
});

describe("replySnippet", () => {
  it("flattens whitespace and keeps the start of the message", () => {
    expect(replySnippet("  Patch notes\n\nare   up  ")).toBe("Patch notes are up");
    expect(replySnippet("a".repeat(300))).toHaveLength(140);
  });
});
