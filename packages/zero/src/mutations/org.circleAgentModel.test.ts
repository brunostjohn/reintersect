import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { orgClientMutators } from "#mutations/index";

const BRUNO_CTX = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const FABIA_CTX = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const workspaceModels = Effect.fn("test.workspaceModels")(function* () {
  const db = yield* PrismaService;

  return yield* db.circleAgentWorkspaceModel.findMany({
    where: { organizationId: REINTERSECT_ORG_ID },
    select: { provider: true, modelId: true, reasoningEffort: true },
    orderBy: { provider: "asc" },
  });
});

describe("[zero.client] org circle agent model settings", () => {
  it.effect(
    "lets an owner set, replace, and clear one model per provider",
    Effect.fn(
      function* () {
        yield* runMutator(orgClientMutators.setCircleAgentModel, {
          args: { provider: "OpenAICodex", modelId: "gpt-5.5", reasoningEffort: null },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(orgClientMutators.setCircleAgentModel, {
          args: {
            provider: "AnthropicClaudeCode",
            modelId: "claude-opus-4-5",
            reasoningEffort: null,
          },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(orgClientMutators.setCircleAgentModel, {
          args: { provider: "OpenAICodex", modelId: "gpt-5.5-mini", reasoningEffort: "high" },
          ctx: BRUNO_CTX,
        });

        expect(yield* workspaceModels()).toStrictEqual([
          { provider: "OpenAICodex", modelId: "gpt-5.5-mini", reasoningEffort: "high" },
          { provider: "AnthropicClaudeCode", modelId: "claude-opus-4-5", reasoningEffort: null },
        ]);

        const clears = yield* Effect.forEach(["AnthropicClaudeCode", "AnthropicClaudeCode"], () =>
          runMutator(orgClientMutators.clearCircleAgentModel, {
            args: { provider: "AnthropicClaudeCode" },
            ctx: BRUNO_CTX,
          }).pipe(Effect.exit),
        );

        expect(clears).toStrictEqual([Exit.succeed(undefined), Exit.succeed(undefined)]);
        expect(yield* workspaceModels()).toStrictEqual([
          { provider: "OpenAICodex", modelId: "gpt-5.5-mini", reasoningEffort: "high" },
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "records which provider wins and clears the choice",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* runMutator(orgClientMutators.setCircleAgentProvider, {
          args: { provider: "OpenAICodex" },
          ctx: BRUNO_CTX,
        });

        const chosen = yield* db.organization.findUniqueOrThrow({
          where: { id: REINTERSECT_ORG_ID },
          select: { circleAgentProvider: true },
        });

        yield* runMutator(orgClientMutators.setCircleAgentProvider, {
          args: { provider: null },
          ctx: BRUNO_CTX,
        });

        const cleared = yield* db.organization.findUniqueOrThrow({
          where: { id: REINTERSECT_ORG_ID },
          select: { circleAgentProvider: true },
        });

        expect(chosen.circleAgentProvider).toBe("OpenAICodex");
        expect(cleared.circleAgentProvider).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a workspace member who isn't an owner or admin",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const setModel = yield* runMutator(orgClientMutators.setCircleAgentModel, {
          args: { provider: "OpenAICodex", modelId: "gpt-5.5", reasoningEffort: null },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);
        const setProvider = yield* runMutator(orgClientMutators.setCircleAgentProvider, {
          args: { provider: "OpenAICodex" },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(setModel).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(setProvider).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* workspaceModels()).toStrictEqual([]);
        expect(
          yield* db.organization.findUniqueOrThrow({
            where: { id: REINTERSECT_ORG_ID },
            select: { circleAgentProvider: true },
          }),
        ).toStrictEqual({ circleAgentProvider: null });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
