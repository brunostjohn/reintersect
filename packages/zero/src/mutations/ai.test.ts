import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit, Option } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { aiClientMutators } from "#mutations/index";

const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const fabiaContext = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: FABIA_USER_ID,
};

const seedConversation = Effect.fn("test.seedConversation")(function* (memberId: string) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.memberAgentConversation.create({
    data: { id, memberId, organizationId: REINTERSECT_ORG_ID, title: "New Chat" },
  });

  return id;
});

describe("[zero.client] ai conversation mutators", () => {
  it.effect(
    "renames a conversation the caller owns",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = yield* seedConversation(BRUNO_MEMBER_ID);

        const result = yield* runMutator(aiClientMutators.conversationTitle, {
          args: { id, title: "Renamed" },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const conversation = yield* db.memberAgentConversation
          .findFirst({ where: { id } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(conversation.title).toBe("Renamed");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to rename a conversation belonging to another member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = yield* seedConversation(BRUNO_MEMBER_ID);

        const result = yield* runMutator(aiClientMutators.conversationTitle, {
          args: { id, title: "Stolen" },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));

        const conversation = yield* db.memberAgentConversation
          .findFirst({ where: { id } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(conversation.title).toBe("New Chat");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "sets the model and the reasoning effort on an owned conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = yield* seedConversation(BRUNO_MEMBER_ID);

        yield* runMutator(aiClientMutators.setConversationModel, {
          args: { id, modelProvider: "AnthropicClaudeCode", modelId: "claude-opus-4" },
          ctx: brunoContext,
        });
        yield* runMutator(aiClientMutators.setConversationReasoningEffort, {
          args: { id, reasoningEffort: "high" },
          ctx: brunoContext,
        });

        const conversation = yield* db.memberAgentConversation
          .findFirst({ where: { id } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(conversation.modelProvider).toBe("AnthropicClaudeCode");
        expect(conversation.modelId).toBe("claude-opus-4");
        expect(conversation.reasoningEffort).toBe("high");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
