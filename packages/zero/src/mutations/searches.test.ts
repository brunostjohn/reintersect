import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { Effect, Exit, Option } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { searchesClientMutators } from "#mutations/index";

describe("[zero.client] searches.create", () => {
  it.effect(
    "should create a search query",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const searchId = createId();

        const mutatorResult = yield* runMutator(searchesClientMutators.create, {
          args: {
            createdAt: Date.now(),
            id: searchId,
            query: "test search",
            type: "posts",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const createdSearch = yield* db.searchQuery
          .findFirst({
            where: { id: searchId },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(createdSearch.query).toBe("test search");
        expect(createdSearch.memberId).toBe(BRUNO_MEMBER_ID);
        expect(createdSearch.type).toBe("posts");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should create a search query with optional fields",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const searchId = createId();

        const mutatorResult = yield* runMutator(searchesClientMutators.create, {
          args: {
            createdAt: Date.now(),
            id: searchId,
            query: "test with post",
            type: "posts",
            postId: testPostId(0),
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const createdSearch = yield* db.searchQuery
          .findFirst({
            where: { id: searchId },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(createdSearch.query).toBe("test with post");
        expect(createdSearch.selectedPostId).toBe(testPostId(0));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] searches.delete", () => {
  it.effect(
    "should delete own search query",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const searchQuery = yield* db.searchQuery.create({
          data: {
            query: "to be deleted",
            memberId: BRUNO_MEMBER_ID,
            type: "posts",
          },
        });

        const mutatorResult = yield* runMutator(searchesClientMutators.delete, {
          args: { id: searchQuery.id },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const deletedSearch = yield* db.searchQuery
          .findFirst({
            where: { id: searchQuery.id },
          })
          .pipe(Effect.map(Option.fromNullable));

        expect(deletedSearch.pipe(Option.isNone)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail to delete another member's search query",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const searchQuery = yield* db.searchQuery.create({
          data: {
            query: "Bruno's search",
            memberId: BRUNO_MEMBER_ID,
            type: "posts",
          },
        });

        const mutatorResult = yield* runMutator(searchesClientMutators.delete, {
          args: { id: searchQuery.id },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
