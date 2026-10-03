import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { MeilisearchTest, MeilisearchTestLayer, S3TestLayer } from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { BRUNO_TEAM_ID, createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Cause, Effect, Exit, Layer, Logger } from "effect";
import {
  IndexSlackImportConversations,
  indexSlackImportConversations,
} from "./indexSlackImportConversations";

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  MeilisearchTestLayer,
  S3TestLayer,
);

interface CapturedLog {
  readonly level: string;
  readonly message: unknown;
}

const captureLogs = (logs: CapturedLog[]) =>
  Logger.replace(
    Logger.defaultLogger,
    Logger.make(({ logLevel, message }) => {
      logs.push({ level: logLevel.label, message });
    }),
  );

const seed = Effect.gen(function* () {
  const db = yield* PrismaService;

  const actor = yield* db.actor.create({ data: { kind: "imported", displayName: "Kai" } });

  yield* Effect.forEach(["first-thread-aaaa1111", "second-thread-bbbb2222"], (id, index) =>
    db.teamMessageBoardPost.create({
      data: {
        id,
        title: textDocument(`Thread ${index}`),
        content: textDocument(`Body ${index}`),
        teamId: BRUNO_TEAM_ID,
        authorId: actor.id,
        comments: {
          create: [
            { content: textDocument(`Reply ${index}a`), authorId: actor.id },
            { content: textDocument(`Reply ${index}b`), authorId: actor.id },
          ],
        },
      },
    }),
  );
});

describe("indexSlackImportConversations", () => {
  it.effect("adds every post and reply in one batch per index", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* seed;
      yield* indexSlackImportConversations({
        postIds: ["first-thread-aaaa1111", "second-thread-bbbb2222", "deleted-thread-cccc3333"],
      });

      const posts = yield* meilisearch.getPosts;
      const comments = yield* meilisearch.getComments;

      expect(Array.map(posts.added, ({ id }) => id).sort()).toEqual([
        "first-thread-aaaa1111",
        "second-thread-bbbb2222",
      ]);
      expect(posts.added[0]).toMatchObject({ authorName: "Kai", teamId: BRUNO_TEAM_ID });
      expect(comments.added).toHaveLength(4);
      expect(yield* meilisearch.getWaitedTaskUids).toHaveLength(2);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("waits for nothing when no conversation is left", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* indexSlackImportConversations({ postIds: ["deleted-thread-cccc3333"] });

      expect((yield* meilisearch.getPosts).added).toEqual([]);
      expect(yield* meilisearch.getWaitedTaskUids).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("only logs the conversations after the final attempt fails", () =>
    Effect.gen(function* () {
      const logs: CapturedLog[] = [];
      const payload = { postIds: ["first-thread-aaaa1111", "second-thread-bbbb2222"] };

      const exit = yield* Effect.exit(
        (
          IndexSlackImportConversations.onFinalFailure?.(payload, Cause.die("boom")) ?? Effect.void
        ).pipe(Effect.provide(captureLogs(logs))),
      );

      expect(exit).toStrictEqual(Exit.void);
      expect(logs).toEqual([{ level: "WARN", message: [expect.any(String), payload] }]);
    }).pipe(Effect.provide(testLayer)),
  );
});
