import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { Effect } from "effect";
import { createAllDbsLayer, runMutator, validParagraphContent } from "#__test__/index";
import { type AutoShareChoice, aiClientMutators } from "#mutations/index";

const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

interface SeedCircleOptions {
  readonly visibility: "public" | "private";
  readonly external?: boolean;
  readonly connected?: boolean;
}

const seedAutoShareCircle = Effect.fn("test.seedAutoShareCircle")(function* ({
  visibility,
  external = false,
  connected = false,
}: SeedCircleOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.team.create({
    data: {
      id,
      name: "Everyone",
      emoji: "🌍",
      slug: `everyone-${id}`,
      orgId: REINTERSECT_ORG_ID,
      visibility,
      external,
    },
  });
  yield* db.organization.update({
    where: { id: REINTERSECT_ORG_ID },
    data: { agentChatAutoShareTeamId: id },
  });
  yield* db.teamConnection
    .create({
      data: {
        status: "active",
        secret: { create: { linkNonce: createId() } },
        peers: {
          create: {
            kind: "reintersect",
            role: "host",
            status: "active",
            teamId: id,
            displayName: "Acme",
          },
        },
      },
    })
    .pipe(Effect.when(() => connected));

  return id;
});

const share = (shareId = createId()) => ({ _tag: "share" as const, shareId });

const startGenerationArgs = (conversationId: string, autoShare?: AutoShareChoice) => ({
  conversationId,
  streamId: createId(),
  eventId: createUlid(Date.now()),
  assistantMessageId: createId(),
  assistantEventId: createUlid(Date.now() + 1),
  startedAt: Date.now() + 2500,
  modelProvider: "OpenAICodex" as const,
  modelId: "gpt-5.5",
  userMessage: { id: createId(), content: validParagraphContent },
  autoShare,
});

const circleShares = Effect.fn("test.circleShares")(function* (conversationId: string) {
  const db = yield* PrismaService;

  return yield* db.sharedCircleToMemberAgentConversation.findMany({
    where: { conversationId },
    select: { id: true, teamId: true, permission: true, grantedById: true },
  });
});

const layer = () => createAllDbsLayer({ seed: true });

describe("[zero.client] workspace auto-share on new agent chats", () => {
  it.effect(
    "shares a new chat with the workspace circle under the caller's share id",
    Effect.fn(function* () {
      const teamId = yield* seedAutoShareCircle({ visibility: "public" });
      const conversationId = createId();
      const autoShareId = createId();

      yield* runMutator(aiClientMutators.startGeneration, {
        args: startGenerationArgs(conversationId, share(autoShareId)),
        ctx: brunoContext,
      });

      expect(yield* circleShares(conversationId)).toStrictEqual([
        { id: autoShareId, teamId, permission: "readWrite", grantedById: BRUNO_MEMBER_ID },
      ]);
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps a new chat private when the owner chose to, or when nothing asked to share",
    Effect.fn(function* () {
      yield* seedAutoShareCircle({ visibility: "public" });
      const keptPrivateId = createId();
      const unaskedId = createId();

      yield* runMutator(aiClientMutators.startGeneration, {
        args: startGenerationArgs(keptPrivateId, { _tag: "keepPrivate" }),
        ctx: brunoContext,
      });
      yield* runMutator(aiClientMutators.startGeneration, {
        args: startGenerationArgs(unaskedId),
        ctx: brunoContext,
      });

      expect(yield* circleShares(keptPrivateId)).toStrictEqual([]);
      expect(yield* circleShares(unaskedId)).toStrictEqual([]);
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "does nothing while the workspace has no auto-share circle",
    Effect.fn(function* () {
      const conversationId = createId();

      yield* runMutator(aiClientMutators.startGeneration, {
        args: startGenerationArgs(conversationId, share()),
        ctx: brunoContext,
      });

      expect(yield* circleShares(conversationId)).toStrictEqual([]);
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "skips a circle that is no longer public, came from a Slack connection, or is connected",
    Effect.fn(function* () {
      const targets = [
        { visibility: "private" as const },
        { visibility: "public" as const, external: true },
        { visibility: "public" as const, connected: true },
      ];

      const shareCounts = yield* Effect.forEach(targets, (target) =>
        Effect.gen(function* () {
          const conversationId = createId();

          yield* seedAutoShareCircle(target);
          yield* runMutator(aiClientMutators.startGeneration, {
            args: startGenerationArgs(conversationId, share()),
            ctx: brunoContext,
          });

          return (yield* circleShares(conversationId)).length;
        }),
      );

      expect(shareCounts).toStrictEqual([0, 0, 0]);
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "never shares a chat on a later message",
    Effect.fn(function* () {
      const conversationId = createId();

      yield* runMutator(aiClientMutators.startGeneration, {
        args: startGenerationArgs(conversationId),
        ctx: brunoContext,
      });

      const db = yield* PrismaService;

      yield* seedAutoShareCircle({ visibility: "public" });
      yield* db.memberAgentConversationState.update({
        where: { id: conversationId },
        data: { generationRequestedAt: null },
      });
      yield* runMutator(aiClientMutators.startGeneration, {
        args: startGenerationArgs(conversationId, share()),
        ctx: brunoContext,
      });

      expect(yield* circleShares(conversationId)).toStrictEqual([]);
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );
});
