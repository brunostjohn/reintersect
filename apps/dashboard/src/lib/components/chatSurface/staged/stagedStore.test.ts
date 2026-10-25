import type { StagedEntry } from "./types";
import { it } from "@effect/vitest";
import { Array, Duration, Effect, Exit, Option } from "effect";
import { afterEach, describe, expect, vi } from "vitest";
import { STAGED_PUBLISHED_MEMORY } from "./stagedPublished";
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

const MEMORY_MS = Duration.toMillis(STAGED_PUBLISHED_MEMORY);

const fakeIndexedDb = (meta: Map<string, unknown>) => {
  const request = (result: unknown) => {
    const pending: { result: unknown; onsuccess?: () => void } = { result };

    queueMicrotask(() => pending.onsuccess?.());

    return pending;
  };
  const objectStore = {
    get: (key: string) => request(meta.get(key)),
    put: (value: unknown, key: string) => {
      meta.set(key, value);
    },
  };
  const database = {
    transaction: () => {
      const transaction: { oncomplete?: () => void; objectStore: () => typeof objectStore } = {
        objectStore: () => objectStore,
      };

      setTimeout(() => transaction.oncomplete?.(), 0);

      return transaction;
    },
  };

  return { open: () => request(database) };
};

afterEach(() => vi.unstubAllGlobals());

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

  it.effect("remembers each published message once, newest first, from the given time on", () =>
    Effect.gen(function* () {
      const store = makeMemoryStagedStore();

      yield* store.markPublished("message-1", 1000);
      yield* store.markPublished("message-2", 2000);
      yield* store.markPublished("message-1", 3000);

      expect(yield* store.published(0)).toEqual(["message-1", "message-2"]);
      expect(yield* store.published(2500)).toEqual(["message-1"]);
    }),
  );

  it.effect("forgets marks older than the retention window and keeps the 50 newest", () =>
    Effect.gen(function* () {
      const store = makeMemoryStagedStore();

      yield* store.markPublished("message-old", 0);
      yield* store.markPublished("message-new", MEMORY_MS + 1);

      expect(yield* store.published(0)).toEqual(["message-new"]);

      yield* Effect.forEach(
        Array.range(1, 60),
        (index) => store.markPublished(`message-${index}`, MEMORY_MS + 1 + index),
        { discard: true },
      );

      const kept = yield* store.published(0);

      expect(kept).toHaveLength(50);
      expect(kept[0]).toBe("message-60");
      expect(kept).toContain("message-11");
      expect(kept).not.toContain("message-10");
      expect(kept).not.toContain("message-new");
    }),
  );
});

describe("indexedDbStagedStore", () => {
  it.effect("reports storage as unavailable where IndexedDB is missing", () =>
    Effect.gen(function* () {
      const store = yield* indexedDbStagedStore;

      const put = yield* Effect.exit(store.put(ENTRY));
      const device = yield* Effect.exit(store.deviceId);
      const mark = yield* Effect.exit(store.markPublished("message-1", 1000));
      const published = yield* Effect.exit(store.published(0));

      expect(put).toEqual(Exit.fail(new StagedStoreUnavailable()));
      expect(device).toEqual(Exit.fail(new StagedStoreUnavailable()));
      expect(mark).toEqual(Exit.fail(new StagedStoreUnavailable()));
      expect(published).toEqual(Exit.fail(new StagedStoreUnavailable()));
    }),
  );

  it.effect("keeps the published marks as one list in the meta store and reads them back", () =>
    Effect.gen(function* () {
      const meta = new Map<string, unknown>();

      vi.stubGlobal("indexedDB", fakeIndexedDb(meta));

      const store = yield* indexedDbStagedStore;

      yield* store.markPublished("message-1", 1000);
      yield* store.markPublished("message-2", 2000);

      expect(yield* store.published(0)).toEqual(["message-2", "message-1"]);
      expect(yield* store.published(1500)).toEqual(["message-2"]);
      expect(meta.get("published")).toEqual([
        { messageId: "message-2", publishedAt: 2000 },
        { messageId: "message-1", publishedAt: 1000 },
      ]);
    }),
  );

  it.effect("prunes the stored marks by age on every write", () =>
    Effect.gen(function* () {
      const meta = new Map<string, unknown>([
        ["published", [{ messageId: "message-old", publishedAt: 0 }]],
      ]);

      vi.stubGlobal("indexedDB", fakeIndexedDb(meta));

      const store = yield* indexedDbStagedStore;

      yield* store.markPublished("message-new", MEMORY_MS + 1);

      expect(yield* store.published(0)).toEqual(["message-new"]);
    }),
  );

  it.effect(
    "reads stored marks that don't decode as none and replaces them on the next write",
    () =>
      Effect.gen(function* () {
        const meta = new Map<string, unknown>([["published", [{ messageId: 7 }, "message-1"]]]);

        vi.stubGlobal("indexedDB", fakeIndexedDb(meta));

        const store = yield* indexedDbStagedStore;

        expect(yield* store.published(0)).toEqual([]);

        yield* store.markPublished("message-2", 2000);

        expect(yield* store.published(0)).toEqual(["message-2"]);
        expect(meta.get("published")).toEqual([{ messageId: "message-2", publishedAt: 2000 }]);
      }),
  );
});
