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
import { createAllDbsLayer, runMutator, validParagraphContent } from "#__test__/index";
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
            type: "post",
            surface: "palette",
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
        expect(createdSearch.type).toBe("post");
        expect(createdSearch.surface).toBe("palette");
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
            type: "post",
            surface: "palette",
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

describe("[zero.client] searches.create targets", () => {
  it.effect(
    "stores decision, file, agent conversation, and action targets with their surface",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const runId = createId();
        const decisionId = createId();
        const fileUploadId = createId();
        const agentConversationId = createId();
        const actionId = createId();
        const ctx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

        yield* db.teamMessageBoardPostDecisionRun.create({
          data: {
            id: runId,
            postId: testPostId(0),
            resultDecisionId: decisionId,
            status: "published",
          },
        });
        yield* db.teamMessageBoardPostDecision.create({
          data: {
            id: decisionId,
            postId: testPostId(0),
            sourceRunId: runId,
            titleText: "Ship it",
            document: validParagraphContent,
            summaryText: "Ship it",
          },
        });
        yield* db.fileUpload.create({
          data: {
            id: fileUploadId,
            fileName: "brief.pdf",
            mimeType: "application/pdf",
            fileSize: 1024,
            memberId: BRUNO_MEMBER_ID,
            bucket: "uploads",
            objectUrl: "uploads/brief.pdf",
            status: "Uploaded",
          },
        });
        yield* db.memberAgentConversation.create({
          data: {
            id: agentConversationId,
            memberId: BRUNO_MEMBER_ID,
            organizationId: REINTERSECT_ORG_ID,
            title: "Planning",
          },
        });

        const searches = [
          {
            id: createId(),
            type: "decision" as const,
            surface: "palette" as const,
            decisionId,
            postId: testPostId(0),
          },
          { id: createId(), type: "file" as const, surface: "mentions" as const, fileUploadId },
          {
            id: createId(),
            type: "agent_conversation" as const,
            surface: "mentions" as const,
            agentConversationId,
          },
          { id: createId(), type: "action" as const, surface: "palette" as const, actionId },
        ];

        yield* Effect.forEach(searches, (search) =>
          runMutator(searchesClientMutators.create, {
            args: { ...search, query: "ship", createdAt: Date.now() },
            ctx,
          }),
        );

        const stored = yield* db.searchQuery.findMany({
          where: { id: { in: searches.map(({ id }) => id) } },
        });
        const byId = new Map(stored.map((row) => [row.id, row]));
        const [decision, file, conversation, action] = searches.map(({ id }) => byId.get(id));

        expect(decision).toMatchObject({
          type: "decision",
          surface: "palette",
          selectedDecisionId: decisionId,
          selectedPostId: testPostId(0),
          memberId: BRUNO_MEMBER_ID,
        });
        expect(file).toMatchObject({
          type: "file",
          surface: "mentions",
          selectedFileUploadId: fileUploadId,
        });
        expect(conversation).toMatchObject({
          type: "agent_conversation",
          surface: "mentions",
          selectedAgentConversationId: agentConversationId,
        });
        expect(action).toMatchObject({
          type: "action",
          surface: "palette",
          selectedActionId: actionId,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects an unknown result type or surface",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const ctx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
        const badTypeId = createId();
        const badSurfaceId = createId();

        const badType = yield* runMutator(searchesClientMutators.create, {
          args: {
            id: badTypeId,
            query: "bad",
            // @ts-expect-error unknown result type must fail validation
            type: "posts",
            surface: "palette",
            createdAt: Date.now(),
          },
          ctx,
        }).pipe(Effect.exit);
        const badSurface = yield* runMutator(searchesClientMutators.create, {
          args: {
            id: badSurfaceId,
            query: "bad",
            type: "post",
            // @ts-expect-error unknown surface must fail validation
            surface: "sidebar",
            createdAt: Date.now(),
          },
          ctx,
        }).pipe(Effect.exit);

        expect(Exit.isFailure(badType)).toBe(true);
        expect(Exit.isFailure(badSurface)).toBe(true);
        expect(
          yield* db.searchQuery.count({ where: { id: { in: [badTypeId, badSurfaceId] } } }),
        ).toBe(0);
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
            type: "post",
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
            type: "post",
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
