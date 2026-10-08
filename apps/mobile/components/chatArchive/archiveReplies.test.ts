/// <reference types="jest" />

import { createHash } from "node:crypto";
import { Effect } from "effect";
import { archiveMessageId, archiveSourceKey, replySnippet } from "./archiveReplies";

jest.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  digestStringAsync: (_algorithm: string, data: string) =>
    Promise.resolve(
      jest
        .requireActual<typeof import("node:crypto")>("node:crypto")
        .createHash("sha256")
        .update(data)
        .digest("hex"),
    ),
}));

describe("archiveMessageId", () => {
  it("derives the id the import writes for an archive message", async () => {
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

describe("archiveSourceKey", () => {
  it("keys a message by its channel and source id", () => {
    expect(archiveSourceKey({ sourceChannelId: "c1", sourceMessageId: "m1" })).toBe("c1/m1");
  });
});
