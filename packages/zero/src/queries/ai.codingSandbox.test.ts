import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import {
  at,
  brunoContext,
  createAllDbsLayer,
  fabiaContext,
  grantMemberShare,
  runZQL,
  seedConversation,
} from "#__test__/index";
import { aiQueries } from "#queries/ai";

const seedSandbox = Effect.fn("test.seedSandbox")(function* (conversationId: string) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.memberAgentConversationCodingSandbox.create({
    data: {
      id,
      conversationId,
      vercelSandboxName: `sandbox-${id}`,
      state: "Stopped",
      lastTurnAt: at(0),
      expiresAt: at(60),
      terminalIdleUntil: at(30),
      wakeFailedAt: at(10),
    },
  });

  return id;
});

const sandboxFor = (conversationId: string, ctx: typeof brunoContext) =>
  runZQL(aiQueries.codingSandbox.fn({ args: { conversationId }, ctx }));

describe("ai.codingSandbox", () => {
  it.effect(
    "returns the conversation's sandbox with its liveness fields",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const otherConversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(1),
        });
        const sandboxId = yield* seedSandbox(conversationId);

        yield* seedSandbox(otherConversationId);

        const sandbox = yield* sandboxFor(conversationId, brunoContext);

        expect(sandbox?.id).toBe(sandboxId);
        expect(sandbox?.state).toBe("Stopped");
        expect(sandbox?.terminalIdleUntil).toBe(at(30).getTime());
        expect(sandbox?.wakeFailedAt).toBe(at(10).getTime());
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "returns undefined when the conversation has no sandbox",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });

        expect(yield* sandboxFor(conversationId, brunoContext)).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "hides the sandbox until the conversation is shared",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const sandboxId = yield* seedSandbox(conversationId);

        expect(yield* sandboxFor(conversationId, fabiaContext)).toBeUndefined();

        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID, permission: "read" });

        expect((yield* sandboxFor(conversationId, fabiaContext))?.id).toBe(sandboxId);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
