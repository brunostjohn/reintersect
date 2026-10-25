import type { JSONContent } from "@tiptap/core";
import type {
  StagedEntry,
  StagedEntryFile,
  StagedEvent,
  StagedLiveUploadsShape,
  StagedPublishRequest,
  StagedRequestError,
} from "./types";
import { it } from "@effect/vitest";
import { Deferred, Effect, Fiber, Layer, Option, TestClock } from "effect";
import { afterEach, beforeEach, describe, expect, vi } from "vitest";
import {
  StagedApi,
  StagedMessageGone,
  StagedRequestRejected,
  StagedRequestUnreachable,
} from "./stagedApi";
import { withStagedLock } from "./stagedLocks";
import {
  noLiveUploads,
  runPendingEntries,
  runStagedEntry,
  StagedEvents,
  StagedLiveUploadFailed,
  StagedLiveUploads,
} from "./stagedPipeline";
import { makeMemoryStagedStore, StagedStore, StagedStoreUnavailable } from "./stagedStore";

const TYPED = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Deck" }] }],
};

const CIRCLE = { kind: "circle", teamId: "team-launch", postId: undefined } as const;

const file = (name: string, overrides: Partial<StagedEntryFile> = {}): StagedEntryFile => ({
  localId: `local-${name}`,
  kind: "image",
  blob: new Blob(["png"], { type: "image/png" }),
  fileName: name,
  mimeType: "image/png",
  fileSize: 3,
  ...overrides,
});

const entry = (overrides: Partial<StagedEntry> = {}): StagedEntry => ({
  messageId: "message-1",
  memberId: "member-sam",
  target: CIRCLE,
  composerKey: "circleChat:team-launch",
  body: TYPED,
  replyToMessageId: undefined,
  memo: false,
  product: "web",
  sentAt: 1000,
  order: 1000,
  queue: overrides.messageId ?? "message-1",
  conversationIds: undefined,
  files: [file("deck.png"), file("chart.png")],
  state: "pending",
  ...overrides,
});

const LIVE_DECK: JSONContent = {
  type: "image",
  attrs: { id: "upload-live-deck", fileName: "deck.png" },
};

interface WorldScript {
  readonly upload?: (file: StagedEntryFile) => Effect.Effect<string, StagedRequestError>;
  readonly publish?: (request: StagedPublishRequest) => Effect.Effect<void, StagedRequestError>;
  readonly markFailed?: Effect.Effect<void, StagedRequestError>;
  readonly live?: StagedLiveUploadsShape;
  readonly progress?: number;
  readonly markPublished?: Effect.Effect<void, StagedStoreUnavailable>;
}

interface FailedMark {
  readonly messageId: string;
  readonly failedLocalIds: ReadonlyArray<string>;
}

const liveUpload = (
  localId: string,
  settle: Effect.Effect<JSONContent, StagedLiveUploadFailed>,
): StagedLiveUploadsShape => ({
  adopt: (_messageId, candidate) =>
    candidate.localId === localId ? Option.some(settle) : Option.none(),
});

const makeWorld = (entries: ReadonlyArray<StagedEntry>, script: WorldScript = {}) => {
  const memory = makeMemoryStagedStore();
  const store = StagedStore.of({
    ...memory,
    markPublished: (messageId, publishedAt) =>
      script.markPublished ?? memory.markPublished(messageId, publishedAt),
  });
  const uploads: string[] = [];
  const publishes: StagedPublishRequest[] = [];
  const drops: string[] = [];
  const marks: FailedMark[] = [];
  const events: StagedEvent[] = [];

  const api = StagedApi.of({
    upload: ({ file: uploaded, onProgress }) =>
      Effect.sync(() => uploads.push(uploaded.fileName)).pipe(
        Effect.andThen(script.progress === undefined ? Effect.void : onProgress(script.progress)),
        Effect.andThen(script.upload?.(uploaded) ?? Effect.succeed(`upload-${uploaded.localId}`)),
      ),
    publish: (request) =>
      Effect.sync(() => publishes.push(request)).pipe(
        Effect.andThen(script.publish?.(request) ?? Effect.void),
      ),
    drop: ({ messageId }) =>
      Effect.sync(() => {
        drops.push(messageId);
      }),
    markFailed: ({ messageId, failedLocalIds }) =>
      Effect.sync(() => marks.push({ messageId, failedLocalIds })).pipe(
        Effect.andThen(script.markFailed ?? Effect.void),
      ),
  });
  const layer = Layer.mergeAll(
    Layer.succeed(StagedStore, store),
    Layer.succeed(StagedApi, api),
    Layer.succeed(
      StagedEvents,
      StagedEvents.of({
        publish: (event) =>
          Effect.sync(() => {
            events.push(event);
          }),
      }),
    ),
    Layer.succeed(StagedLiveUploads, script.live ?? noLiveUploads),
  );
  const seed = Effect.forEach(entries, (staged) => store.put(staged), { discard: true });

  return { store, uploads, publishes, drops, marks, events, layer, seed };
};

beforeEach(() => vi.stubGlobal("navigator", {}));

afterEach(() => vi.unstubAllGlobals());

describe("runStagedEntry", () => {
  it.effect("uploads every file, then publishes the text and the upload nodes in order", () =>
    Effect.gen(function* () {
      const world = makeWorld([entry()]);

      yield* world.seed;

      const outcome = yield* runStagedEntry("message-1").pipe(Effect.provide(world.layer));

      expect(outcome).toBe("published");
      expect(world.uploads).toEqual(["deck.png", "chart.png"]);
      expect(world.publishes).toEqual([
        expect.objectContaining({
          messageId: "message-1",
          kind: "circle",
          product: "web",
          content: {
            type: "doc",
            content: [
              ...TYPED.content,
              expect.objectContaining({
                type: "image",
                attrs: expect.objectContaining({ id: "upload-local-deck.png" }),
              }),
              expect.objectContaining({
                type: "image",
                attrs: expect.objectContaining({ id: "upload-local-chart.png" }),
              }),
            ],
          },
        }),
      ]);
      expect(Option.isNone(yield* world.store.get("message-1"))).toBe(true);
      expect(world.events.map(({ kind }) => kind)).toContain("published");
    }),
  );

  it.effect("publishes a direct message with the conversation ids minted at send", () =>
    Effect.gen(function* () {
      const conversationIds = { conversationId: "conv-a", reverseConversationId: "conv-b" };
      const world = makeWorld([
        entry({ target: { kind: "direct", toMemberId: "member-kai" }, conversationIds }),
      ]);

      yield* world.seed;
      yield* runStagedEntry("message-1").pipe(Effect.provide(world.layer));

      expect(world.publishes[0]).toMatchObject({ kind: "direct", conversationIds });
    }),
  );

  it.effect("waits for a file's details before publishing it", () =>
    Effect.gen(function* () {
      const deck = file("deck.pdf", { kind: "file", mimeType: "application/pdf" });
      const world = makeWorld([entry({ files: [deck] })]);

      yield* world.seed;

      const outcome = yield* runStagedEntry("message-1").pipe(Effect.provide(world.layer));
      const stored = yield* world.store.get("message-1");

      expect(outcome).toBe("waiting");
      expect(world.publishes).toEqual([]);
      expect(Option.map(stored, ({ files }) => files[0]?.uploadedId)).toEqual(
        Option.some("upload-local-deck.pdf"),
      );
    }),
  );

  it.effect("leaves a video to the page and waits for its node", () =>
    Effect.gen(function* () {
      const demo = file("demo.mov", { kind: "video", mimeType: "video/quicktime" });
      const world = makeWorld([entry({ files: [demo] })]);

      yield* world.seed;

      const outcome = yield* runStagedEntry("message-1").pipe(Effect.provide(world.layer));

      expect(outcome).toBe("waiting");
      expect(world.uploads).toEqual([]);
    }),
  );

  it.effect("publishes queued messages one at a time, in send order, right after the head", () =>
    Effect.gen(function* () {
      const world = makeWorld([
        entry({ messageId: "head", queue: "head", order: 1 }),
        entry({ messageId: "second", queue: "head", order: 2, files: [] }),
        entry({ messageId: "third", queue: "head", order: 3, files: [] }),
      ]);

      yield* world.seed;

      const early = yield* runStagedEntry("third").pipe(Effect.provide(world.layer));

      expect(early).toBe("waiting");
      expect(world.publishes).toEqual([]);

      yield* runStagedEntry("head").pipe(Effect.provide(world.layer));

      expect(world.publishes.map(({ messageId }) => messageId)).toEqual([
        "head",
        "second",
        "third",
      ]);
      expect(world.publishes[1]?.content).toEqual(TYPED);
    }),
  );

  it.effect("holds the queue while its head failed and waits for an answer", () =>
    Effect.gen(function* () {
      const world = makeWorld([
        entry({ messageId: "head", queue: "head", order: 1, state: "failed" }),
        entry({ messageId: "second", queue: "head", order: 2, files: [] }),
      ]);

      yield* world.seed;

      const outcome = yield* runStagedEntry("second").pipe(Effect.provide(world.layer));

      expect(outcome).toBe("waiting");
      expect(world.publishes).toEqual([]);
    }),
  );

  it.effect("fails fast: a refused upload stops the others, keeps the row and announces it", () =>
    Effect.gen(function* () {
      const world = makeWorld([entry()], {
        upload: ({ fileName }) =>
          fileName === "deck.png"
            ? Effect.fail(new StagedRequestRejected({ status: 413 }))
            : Effect.never,
      });

      yield* world.seed;

      const outcome = yield* runStagedEntry("message-1").pipe(Effect.provide(world.layer));
      const stored = yield* world.store.get("message-1");

      expect(outcome).toBe("failed");
      expect(world.drops).toEqual([]);
      expect(Option.map(stored, ({ state }) => state)).toEqual(Option.some("failed"));
      expect(
        Option.map(stored, ({ files }) => files.map(({ fileName, failed }) => [fileName, failed])),
      ).toEqual(
        Option.some([
          ["deck.png", true],
          ["chart.png", undefined],
        ]),
      );
      expect(world.events.map(({ kind }) => kind)).toContain("failed");
      expect(world.publishes).toEqual([]);
      expect(world.marks).toEqual([{ messageId: "message-1", failedLocalIds: ["local-deck.png"] }]);
    }),
  );

  it.effect("keeps the entry failed when the server won't take the failed mark", () =>
    Effect.gen(function* () {
      const world = makeWorld([entry({ files: [file("deck.png")] })], {
        upload: () => Effect.fail(new StagedRequestRejected({ status: 413 })),
        markFailed: Effect.fail(new StagedRequestRejected({ status: 500 })),
      });

      yield* world.seed;

      const outcome = yield* runStagedEntry("message-1").pipe(Effect.provide(world.layer));

      expect(outcome).toBe("failed");
      expect(world.marks).toHaveLength(1);
      expect(Option.map(yield* world.store.get("message-1"), ({ state }) => state)).toEqual(
        Option.some("failed"),
      );
      expect(world.events.map(({ kind }) => kind)).toEqual(["failed"]);
    }),
  );

  it.effect("retries the failed mark a bounded number of times while the network is down", () =>
    Effect.gen(function* () {
      const world = makeWorld([entry({ files: [file("deck.png")] })], {
        upload: () => Effect.fail(new StagedRequestRejected({ status: 413 })),
        markFailed: Effect.fail(new StagedRequestUnreachable()),
      });

      yield* world.seed;

      const fiber = yield* runStagedEntry("message-1").pipe(
        Effect.provide(world.layer),
        Effect.fork,
      );

      yield* TestClock.adjust("1 minute");

      expect(yield* Fiber.join(fiber)).toBe("failed");
      expect(world.marks).toHaveLength(4);
      expect(world.events.map(({ kind }) => kind)).toEqual(["failed"]);
    }),
  );

  it.effect("drops the row when the publish is refused, so the draft can go back", () =>
    Effect.gen(function* () {
      const world = makeWorld([entry({ files: [file("deck.png")] })], {
        publish: () => Effect.fail(new StagedRequestRejected({ status: 409 })),
      });

      yield* world.seed;

      const outcome = yield* runStagedEntry("message-1").pipe(Effect.provide(world.layer));
      const stored = yield* world.store.get("message-1");

      expect(outcome).toBe("failed");
      expect(world.publishes).toHaveLength(1);
      expect(world.drops).toEqual(["message-1"]);
      expect(world.marks).toEqual([]);
      expect(Option.map(stored, ({ state, files }) => [state, files[0]?.failed])).toEqual(
        Option.some(["failed", undefined]),
      );
      expect(world.events.map(({ kind }) => kind)).toEqual(["updated", "publishing", "failed"]);
    }),
  );

  it.effect("defers on an unreachable network and keeps the entry for a later retry", () =>
    Effect.gen(function* () {
      const world = makeWorld([entry({ files: [file("deck.png")] })], {
        upload: () => Effect.fail(new StagedRequestUnreachable()),
      });

      yield* world.seed;

      const fiber = yield* runStagedEntry("message-1").pipe(
        Effect.provide(world.layer),
        Effect.fork,
      );

      yield* TestClock.adjust("1 minute");

      const outcome = yield* Fiber.join(fiber);
      const stored = yield* world.store.get("message-1");

      expect(outcome).toBe("deferred");
      expect(world.uploads).toHaveLength(4);
      expect(Option.map(stored, ({ state }) => state)).toEqual(Option.some("pending"));
      expect(world.events.map(({ kind }) => kind)).toEqual(["deferred"]);
    }),
  );

  it.effect("keeps a confirmed entry whose row is gone, marked gone, so its draft goes back", () =>
    Effect.gen(function* () {
      const world = makeWorld([entry({ files: [], queue: "message-1", confirmedAt: 1500 })], {
        publish: () => Effect.fail(new StagedMessageGone()),
      });

      yield* world.seed;

      const fiber = yield* runStagedEntry("message-1").pipe(
        Effect.provide(world.layer),
        Effect.fork,
      );

      yield* TestClock.adjust("2 minutes");

      expect(yield* Fiber.join(fiber)).toBe("gone");
      expect(Option.map(yield* world.store.get("message-1"), ({ state }) => state)).toEqual(
        Option.some("gone"),
      );
      expect(world.events.map(({ kind }) => kind)).toEqual(["publishing", "gone"]);
      expect(world.drops).toEqual([]);

      const published = world.publishes.length;

      expect(yield* runStagedEntry("message-1").pipe(Effect.provide(world.layer))).toBe("gone");
      expect(world.publishes).toHaveLength(published);
      expect(world.events.map(({ kind }) => kind)).toEqual(["publishing", "gone"]);
    }),
  );

  it.effect("defers an unconfirmed entry until its row exists, then publishes it", () =>
    Effect.gen(function* () {
      const row = { created: false };
      const world = makeWorld([entry({ files: [file("deck.png")] })], {
        publish: () =>
          Effect.suspend(() => (row.created ? Effect.void : Effect.fail(new StagedMessageGone()))),
      });

      yield* world.seed;

      const fiber = yield* runStagedEntry("message-1").pipe(
        Effect.provide(world.layer),
        Effect.fork,
      );

      yield* TestClock.adjust("2 minutes");

      expect(yield* Fiber.join(fiber)).toBe("deferred");
      expect(
        Option.map(yield* world.store.get("message-1"), ({ state, files }) => [
          state,
          files[0]?.uploadedId,
        ]),
      ).toEqual(Option.some(["pending", "upload-local-deck.png"]));
      expect(world.events.map(({ kind }) => kind)).toEqual(["updated", "publishing", "deferred"]);
      expect(world.drops).toEqual([]);

      const attempts = world.publishes.length;

      row.created = true;

      expect(yield* runStagedEntry("message-1").pipe(Effect.provide(world.layer))).toBe(
        "published",
      );
      expect(world.uploads).toEqual(["deck.png"]);
      expect(world.publishes).toHaveLength(attempts + 1);
      expect(world.events.map(({ kind }) => kind)).toEqual([
        "updated",
        "publishing",
        "deferred",
        "publishing",
        "published",
      ]);
      expect(Option.isNone(yield* world.store.get("message-1"))).toBe(true);
    }),
  );

  it.effect("publishes the queue behind a head whose row is gone", () =>
    Effect.gen(function* () {
      const world = makeWorld([
        entry({ messageId: "head", queue: "head", order: 1, state: "gone" }),
        entry({ messageId: "second", queue: "head", order: 2, files: [] }),
      ]);

      yield* world.seed;

      expect(yield* runStagedEntry("second").pipe(Effect.provide(world.layer))).toBe("published");
      expect(world.publishes.map(({ messageId }) => messageId)).toEqual(["second"]);
    }),
  );

  it.effect("finds a message it published finished, never gone, when it runs again", () =>
    Effect.gen(function* () {
      const world = makeWorld([entry({ files: [] })]);

      yield* world.seed;

      expect(yield* runStagedEntry("message-1").pipe(Effect.provide(world.layer))).toBe(
        "published",
      );
      expect(yield* runStagedEntry("message-1").pipe(Effect.provide(world.layer))).toBe("gone");
      expect(world.publishes).toHaveLength(1);
      expect(world.events.map(({ kind }) => kind)).toEqual(["publishing", "published"]);
      expect(Option.isNone(yield* world.store.get("message-1"))).toBe(true);
    }),
  );

  it.effect("marks a message it published with the time it published", () =>
    Effect.gen(function* () {
      const world = makeWorld([entry({ files: [] })]);

      yield* world.seed;
      yield* TestClock.setTime(5000);

      expect(yield* runStagedEntry("message-1").pipe(Effect.provide(world.layer))).toBe(
        "published",
      );
      expect(yield* world.store.published(5000)).toEqual(["message-1"]);
      expect(yield* world.store.published(5001)).toEqual([]);
    }),
  );

  it.effect("still settles published when the store won't keep the mark", () =>
    Effect.gen(function* () {
      const world = makeWorld([entry({ files: [] })], {
        markPublished: Effect.fail(new StagedStoreUnavailable()),
      });

      yield* world.seed;

      expect(yield* runStagedEntry("message-1").pipe(Effect.provide(world.layer))).toBe(
        "published",
      );
      expect(world.publishes).toHaveLength(1);
      expect(world.events.map(({ kind }) => kind)).toEqual(["publishing", "published"]);
      expect(Option.isNone(yield* world.store.get("message-1"))).toBe(true);
      expect(yield* world.store.published(0)).toEqual([]);
    }),
  );
});

describe("runStagedEntry with a page's live uploads", () => {
  it.effect("adopts an upload already in flight without restarting it and holds the lock", () =>
    Effect.gen(function* () {
      const adopted = yield* Deferred.make<void>();
      const landed = yield* Deferred.make<JSONContent, StagedLiveUploadFailed>();

      const world = makeWorld([entry()], {
        live: liveUpload(
          "local-deck.png",
          Deferred.succeed(adopted, undefined).pipe(Effect.andThen(Deferred.await(landed))),
        ),
      });

      yield* world.seed;

      const fiber = yield* runStagedEntry("message-1").pipe(
        Effect.provide(world.layer),
        Effect.fork,
      );

      yield* Deferred.await(adopted);

      const elsewhere = yield* runStagedEntry("message-1").pipe(Effect.provide(world.layer));

      expect(elsewhere).toBe("held");
      expect(world.publishes).toEqual([]);

      yield* Deferred.succeed(landed, LIVE_DECK);

      expect(yield* Fiber.join(fiber)).toBe("published");
      expect(world.uploads).toEqual(["chart.png"]);
      expect(world.publishes[0]?.content).toEqual({
        type: "doc",
        content: [
          ...TYPED.content,
          LIVE_DECK,
          expect.objectContaining({
            attrs: expect.objectContaining({ id: "upload-local-chart.png" }),
          }),
        ],
      });
    }),
  );

  it.effect("uploads the file itself when the live upload fails", () =>
    Effect.gen(function* () {
      const world = makeWorld([entry({ files: [file("deck.png")] })], {
        live: liveUpload("local-deck.png", Effect.fail(new StagedLiveUploadFailed())),
      });

      yield* world.seed;

      const outcome = yield* runStagedEntry("message-1").pipe(Effect.provide(world.layer));

      expect(outcome).toBe("published");
      expect(world.uploads).toEqual(["deck.png"]);
    }),
  );

  it.effect("fails the message when a live video upload fails", () =>
    Effect.gen(function* () {
      const demo = file("demo.mov", { kind: "video", mimeType: "video/quicktime" });
      const world = makeWorld([entry({ files: [demo] })], {
        live: liveUpload("local-demo.mov", Effect.fail(new StagedLiveUploadFailed())),
      });

      yield* world.seed;

      const outcome = yield* runStagedEntry("message-1").pipe(Effect.provide(world.layer));
      const stored = yield* world.store.get("message-1");

      expect(outcome).toBe("failed");
      expect(Option.map(stored, ({ files }) => files[0]?.failed)).toEqual(Option.some(true));
      expect(world.drops).toEqual([]);
      expect(world.marks).toEqual([{ messageId: "message-1", failedLocalIds: ["local-demo.mov"] }]);
      expect(world.events.map(({ kind }) => kind)).toContain("failed");
    }),
  );

  it.effect("reports each fresh upload's progress for its tile", () =>
    Effect.gen(function* () {
      const world = makeWorld([entry({ files: [file("deck.png")] })], { progress: 40 });

      yield* world.seed;
      yield* runStagedEntry("message-1").pipe(Effect.provide(world.layer));

      expect(world.events).toContainEqual({
        kind: "progress",
        messageId: "message-1",
        localId: "local-deck.png",
        progress: 40,
      });
    }),
  );
});

describe("runStagedEntry lock", () => {
  it.effect("skips a message another runner holds and runs it once the lock is free", () =>
    Effect.gen(function* () {
      const acquired = yield* Deferred.make<void>();
      const release = yield* Deferred.make<void>();

      const world = makeWorld([entry({ files: [file("deck.png")] })]);

      yield* world.seed;

      const holder = yield* withStagedLock(
        "message-1",
        Deferred.succeed(acquired, undefined).pipe(Effect.andThen(Deferred.await(release))),
      ).pipe(Effect.fork);

      yield* Deferred.await(acquired);

      const skipped = yield* runStagedEntry("message-1").pipe(Effect.provide(world.layer));

      expect(skipped).toBe("held");
      expect(world.uploads).toEqual([]);

      yield* Deferred.succeed(release, undefined);
      yield* Fiber.join(holder);

      const outcome = yield* runStagedEntry("message-1").pipe(Effect.provide(world.layer));

      expect(outcome).toBe("published");
      expect(world.uploads).toEqual(["deck.png"]);
    }),
  );
});

describe("runPendingEntries", () => {
  it.effect("resumes only the signed-in member's pending entries", () =>
    Effect.gen(function* () {
      const world = makeWorld([
        entry({ messageId: "mine", queue: "mine", files: [file("deck.png")] }),
        entry({ messageId: "theirs", queue: "theirs", memberId: "member-kai" }),
        entry({ messageId: "failed", queue: "failed", state: "failed" }),
      ]);

      yield* world.seed;
      yield* world.store.setActiveMember("member-sam");
      yield* runPendingEntries.pipe(Effect.provide(world.layer));

      expect(world.publishes.map(({ messageId }) => messageId)).toEqual(["mine"]);
      expect(Option.isSome(yield* world.store.get("theirs"))).toBe(true);
    }),
  );
});
