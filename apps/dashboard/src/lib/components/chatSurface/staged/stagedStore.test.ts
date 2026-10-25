import type { StagedEntry } from "./types";
import { it } from "@effect/vitest";
import { Effect, Exit, Option } from "effect";
import { describe, expect } from "vitest";
import { indexedDbStagedStore, makeMemoryStagedStore, StagedStoreUnavailable } from "./stagedStore";

const ENTRY: StagedEntry = {
  messageId: "message-1",
  memberId: "member-sam",
  target: { kind: "direct", toMemberId: "member-kai" },
  composerKey: "message:member-kai",
  body: { type: "doc", content: [] },
  replyToMessageId: undefined,
  memo: true,
  product: "pwa",
  sentAt: 1000,
  order: 1000,
  queue: "message-1",
  conversationIds: { conversationId: "conv-a", reverseConversationId: "conv-b" },
  files: [
    {
      localId: "local-memo",
      kind: "voice",
      blob: new Blob(["webm"], { type: "audio/webm" }),
      fileName: "Voice memo.webm",
      mimeType: "audio/webm",
      fileSize: 4,
      voice: { durationMs: 38_000, peaks: [0.2, 0.6], mimeType: "audio/webm" },
    },
  ],
  state: "pending",
};

describe("makeMemoryStagedStore", () => {
  it.effect("keeps, changes and hands back an entry exactly once", () =>
    Effect.gen(function* () {
      const store = makeMemoryStagedStore();

      yield* store.put(ENTRY);

      const changed = yield* store.update("message-1", (entry) => ({ ...entry, state: "failed" }));
      const missing = yield* store.update("message-missing", (entry) => entry);

      expect(Option.map(changed, ({ state }) => state)).toEqual(Option.some("failed"));
      expect(Option.isNone(missing)).toBe(true);
      expect((yield* store.list).map(({ messageId }) => messageId)).toEqual(["message-1"]);
      expect(Option.map(yield* store.take("message-1"), ({ files }) => files[0]?.voice)).toEqual(
        Option.some(ENTRY.files[0]?.voice),
      );
      expect(Option.isNone(yield* store.take("message-1"))).toBe(true);
    }),
  );

  it.effect("keeps one device id and remembers the signed-in member", () =>
    Effect.gen(function* () {
      const store = makeMemoryStagedStore();

      expect(yield* store.deviceId).toBe(yield* store.deviceId);
      expect(Option.isNone(yield* store.activeMember)).toBe(true);

      yield* store.setActiveMember("member-sam");

      expect(yield* store.activeMember).toEqual(Option.some("member-sam"));
    }),
  );
});

describe("indexedDbStagedStore", () => {
  it.effect("reports storage as unavailable where IndexedDB is missing", () =>
    Effect.gen(function* () {
      const store = yield* indexedDbStagedStore;

      const put = yield* Effect.exit(store.put(ENTRY));
      const device = yield* Effect.exit(store.deviceId);

      expect(put).toEqual(Exit.fail(new StagedStoreUnavailable()));
      expect(device).toEqual(Exit.fail(new StagedStoreUnavailable()));
    }),
  );
});
