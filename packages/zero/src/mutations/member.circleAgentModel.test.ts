import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { memberClientMutators } from "#mutations/index";

const FABIA_CTX = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const memberModel = Effect.fn("test.memberModel")(function* () {
  const db = yield* PrismaService;

  return yield* db.circleAgentMemberModel.findUnique({
    where: { memberId: FABIA_MEMBER_ID },
    select: { provider: true, modelId: true, reasoningEffort: true },
  });
});

describe("[zero.client] member circle agent model override", () => {
  it.effect(
    "sets, replaces, and clears the caller's own override",
    Effect.fn(
      function* () {
        yield* runMutator(memberClientMutators.setCircleAgentModel, {
          args: { provider: "OpenAICodex", modelId: "gpt-5.5", reasoningEffort: null },
          ctx: FABIA_CTX,
        });
        yield* runMutator(memberClientMutators.setCircleAgentModel, {
          args: {
            provider: "AnthropicClaudeCode",
            modelId: "claude-opus-4-5",
            reasoningEffort: "high",
          },
          ctx: FABIA_CTX,
        });

        const replaced = yield* memberModel();
        const clears = yield* Effect.forEach([1, 2], () =>
          runMutator(memberClientMutators.clearCircleAgentModel, { args: {}, ctx: FABIA_CTX }).pipe(
            Effect.exit,
          ),
        );

        expect(replaced).toStrictEqual({
          provider: "AnthropicClaudeCode",
          modelId: "claude-opus-4-5",
          reasoningEffort: "high",
        });
        expect(clears).toStrictEqual([Exit.succeed(undefined), Exit.succeed(undefined)]);
        expect(yield* memberModel()).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a session whose user doesn't own the member",
    Effect.fn(
      function* () {
        const result = yield* runMutator(memberClientMutators.setCircleAgentModel, {
          args: { provider: "OpenAICodex", modelId: "gpt-5.5", reasoningEffort: null },
          ctx: { ...FABIA_CTX, userId: BRUNO_USER_ID },
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* memberModel()).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
