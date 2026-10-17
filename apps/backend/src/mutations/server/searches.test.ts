import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Effect, Exit } from "effect";
import {
  createAllDbsLayer,
  createServerTestLayer,
  expectParseError,
  MockConfigProvider,
  runMutator,
  seedApp,
  seedAppInstall,
  seedDecision,
} from "#__test__/index";
import { searchesServerMutators } from "#mutations/server/searches";

const ctx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const EMPTY_DOCUMENT = { type: "doc", content: [] };

const seedPrivateTargets = Effect.fn("test.seedPrivateTargets")(function* () {
  const db = yield* PrismaService;

  const teamId = createId();
  const postId = createId();
  const fileUploadId = createId();
  const agentConversationId = createId();

  yield* db.team.create({
    data: {
      id: teamId,
      name: "Private search target",
      slug: `private-search-target-${teamId}`,
      emoji: "#",
      orgId: REINTERSECT_ORG_ID,
      teamMembers: { create: { memberId: FABIA_MEMBER_ID, role: "owner" } },
      posts: {
        create: {
          id: postId,
          title: EMPTY_DOCUMENT,
          content: EMPTY_DOCUMENT,
          authorId: FABIA_MEMBER_ID,
        },
      },
    },
  });
  const decisionId = yield* seedDecision({ postId, titleText: "Private call" });
  yield* db.fileUpload.create({
    data: {
      id: fileUploadId,
      fileName: "private.png",
      mimeType: "image/png",
      fileSize: 1,
      memberId: FABIA_MEMBER_ID,
      uploadLocation: "Post",
      locationId: postId,
      bucket: "aphrodite",
      objectUrl: `${REINTERSECT_ORG_ID}/private.png`,
      status: "Uploaded",
    },
  });
  yield* db.memberAgentConversation.create({
    data: {
      id: agentConversationId,
      memberId: FABIA_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Private planning",
    },
  });

  return { agentConversationId, decisionId, fileUploadId, postId };
});

describe("[zero.server] searches.create", () => {
  it.effect(
    "should fail with invalid CUID for id",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(searchesServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: "not-a-valid-cuid",
            query: "test query",
            type: "post",
            surface: "palette",
          },
          ctx,
        }).pipe(Effect.exit);

        expectParseError(mutatorResult, "Invalid cuid2 ID");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects an unknown result type",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();

        const mutatorResult = yield* runMutator(searchesServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id,
            query: "test query",
            // @ts-expect-error unknown result type must fail validation
            type: "posts",
            surface: "palette",
          },
          ctx,
        }).pipe(Effect.exit);

        expect(Exit.isFailure(mutatorResult)).toBe(true);
        expect(yield* db.searchQuery.count({ where: { id } })).toBe(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "captures the opened target and search surface after commit",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const agentConversationId = createId();
        const actionId = createId();

        const decisionId = yield* seedDecision({ postId: testPostId(0), titleText: "Ship it" });
        yield* db.memberAgentConversation.create({
          data: {
            id: agentConversationId,
            memberId: BRUNO_MEMBER_ID,
            organizationId: REINTERSECT_ORG_ID,
            title: "Planning",
          },
        });

        yield* runMutator(searchesServerMutators.create, {
          args: {
            id: createId(),
            createdAt: Date.now(),
            query: "ship",
            type: "decision",
            surface: "palette",
            decisionId,
            postId: testPostId(0),
          },
          ctx,
        });
        yield* runMutator(searchesServerMutators.create, {
          args: {
            id: createId(),
            createdAt: Date.now(),
            query: "plan",
            type: "agent_conversation",
            surface: "mentions",
            agentConversationId,
          },
          ctx,
        });
        yield* runMutator(searchesServerMutators.create, {
          args: {
            id: createId(),
            createdAt: Date.now(),
            query: "new",
            type: "action",
            surface: "palette",
            actionId,
          },
          ctx,
        });

        const captures = yield* posthog.getCapturedEvents;

        expect(captures.map(({ event }) => event)).toEqual([
          "search_result_opened",
          "search_result_opened",
          "search_result_opened",
        ]);
        expect(captures[0]?.properties).toMatchObject({
          query_length: 4,
          result_type: "decision",
          search_surface: "palette",
          target_decision_id: decisionId,
          target_post_id: testPostId(0),
        });
        expect(captures[1]?.properties).toMatchObject({
          result_type: "agent_conversation",
          search_surface: "mentions",
          target_agent_conversation_id: agentConversationId,
        });
        expect(captures[1]?.properties).not.toHaveProperty("target_post_id");
        expect(captures[2]?.properties).toMatchObject({
          result_type: "action",
          search_surface: "palette",
          target_action_id: actionId,
        });
        expect(captures[2]?.properties).toHaveProperty("surface", "backend");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "drops a target the caller cannot read without persisting or capturing it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const { agentConversationId, decisionId, fileUploadId, postId } =
          yield* seedPrivateTargets();
        const targets = [
          { type: "file" as const, fileUploadId },
          { type: "decision" as const, decisionId, postId },
          { type: "decision" as const, postId },
          { type: "post" as const, postId },
          { type: "agent_conversation" as const, agentConversationId },
          { type: "member" as const, memberId: createId() },
          { type: "circle" as const, circleId: createId() },
          { type: "app_object" as const, appId: createId() },
        ];

        for (const target of targets) {
          const id = createId();

          const result = yield* runMutator(searchesServerMutators.create, {
            args: { id, createdAt: Date.now(), query: "private", surface: "palette", ...target },
            ctx,
          }).pipe(Effect.exit);

          expect(Exit.isSuccess(result)).toBe(true);
          expect(yield* db.searchQuery.count({ where: { id } })).toBe(0);
        }

        expect(yield* posthog.getCapturedEvents).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "records an app object only for a usable workspace install or the caller's own dev install",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const revoked = yield* seedApp();
        const othersDev = yield* seedApp();
        const ownDev = yield* seedApp();

        yield* seedAppInstall({ ...revoked, status: "Revoked" });
        yield* seedAppInstall({ ...othersDev, kind: "DevMember", memberId: FABIA_MEMBER_ID });
        yield* seedAppInstall({ ...ownDev, kind: "DevMember", memberId: BRUNO_MEMBER_ID });

        const recorded = yield* Effect.forEach([revoked, othersDev, ownDev], ({ appId }) =>
          Effect.gen(function* () {
            const id = createId();

            yield* runMutator(searchesServerMutators.create, {
              args: {
                id,
                createdAt: Date.now(),
                query: "ticket",
                type: "app_object",
                surface: "palette",
                appId,
              },
              ctx,
            });

            return yield* db.searchQuery.count({ where: { id } });
          }),
        );

        expect(recorded).toEqual([0, 0, 1]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "captures an opened app object with its app once",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const id = createId();
        const { appId, versionId } = yield* seedApp();
        yield* seedAppInstall({ appId, versionId });

        yield* runMutator(searchesServerMutators.create, {
          args: {
            id,
            createdAt: Date.now(),
            query: "ticket",
            type: "app_object",
            surface: "palette",
            appId,
          },
          ctx,
        });

        const captures = yield* posthog.getCapturedEvents;

        expect(yield* db.searchQuery.count({ where: { id, type: "app_object" } })).toBe(1);
        expect(captures.map(({ event }) => event)).toEqual(["search_result_opened"]);
        expect(captures[0]?.properties).toMatchObject({
          query_length: 6,
          result_type: "app_object",
          search_surface: "palette",
          target_app_id: appId,
        });
        expect(JSON.stringify(captures[0]?.properties)).not.toContain("ticket");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "records a file another member uploaded to a circle the caller belongs to",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const id = createId();
        const fileUploadId = createId();

        yield* db.fileUpload.create({
          data: {
            id: fileUploadId,
            fileName: "shared.png",
            mimeType: "image/png",
            fileSize: 1,
            memberId: FABIA_MEMBER_ID,
            uploadLocation: "Post",
            locationId: testPostId(0),
            bucket: "aphrodite",
            objectUrl: `${REINTERSECT_ORG_ID}/shared.png`,
            status: "Uploaded",
          },
        });

        yield* runMutator(searchesServerMutators.create, {
          args: {
            id,
            createdAt: Date.now(),
            query: "shared",
            type: "file",
            surface: "palette",
            fileUploadId,
          },
          ctx,
        });

        expect(yield* db.searchQuery.count({ where: { id } })).toBe(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
