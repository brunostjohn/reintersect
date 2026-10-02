import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID } from "@reintersect/database";
import { Effect } from "effect";
import {
  at,
  brunoContext,
  createAllDbsLayer,
  fabiaContext,
  grantMemberShare,
  runZQL,
  seedCodingCommand,
  seedConversation,
} from "#__test__/index";
import { aiQueries } from "#queries/ai";

interface CommandLookup {
  readonly conversationId: string;
  readonly commandId: string;
  readonly ctx: typeof brunoContext;
}

const commandFor = ({ conversationId, commandId, ctx }: CommandLookup) =>
  runZQL(aiQueries.codingCommand.fn({ args: { conversationId, commandId }, ctx }));

const brunoConversation = seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt: at(0) });

describe("ai.codingCommand", () => {
  it.effect(
    "returns the command with its interactive flag only within its own conversation",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* brunoConversation;
        const otherConversationId = yield* brunoConversation;
        const commandId = yield* seedCodingCommand({ conversationId });

        const command = yield* commandFor({ conversationId, commandId, ctx: brunoContext });

        expect(command?.id).toBe(commandId);
        expect(command?.interactive).toBe(true);
        expect(command?.state).toBe("Running");
        expect(
          yield* commandFor({
            conversationId: otherConversationId,
            commandId,
            ctx: brunoContext,
          }),
        ).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "shows readers shared commands but never another member's personal environment",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* brunoConversation;
        const shared = yield* seedCodingCommand({ conversationId });
        const personal = yield* seedCodingCommand({
          conversationId,
          personalEnvironmentIncluded: true,
        });

        expect(
          yield* commandFor({ conversationId, commandId: shared, ctx: fabiaContext }),
        ).toBeUndefined();

        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID, permission: "read" });

        const visible = yield* commandFor({ conversationId, commandId: shared, ctx: fabiaContext });

        expect(visible?.id).toBe(shared);
        expect(
          yield* commandFor({ conversationId, commandId: personal, ctx: fabiaContext }),
        ).toBeUndefined();
        expect(
          (yield* commandFor({ conversationId, commandId: personal, ctx: brunoContext }))?.id,
        ).toBe(personal);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
