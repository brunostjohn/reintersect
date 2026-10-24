import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  type ModelProvider,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { Effect, Exit } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { runInServerTransaction } from "#__test__/serverTransaction";
import { memberServerMutators } from "#mutations/server/member";
import { orgServerMutators } from "#mutations/server/org";

const BRUNO_CTX = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const FABIA_CTX = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const settingEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const captures = yield* posthog.getCapturedEvents;

  return captures
    .filter(({ event }) => event === "circle_agent_model_setting_changed")
    .map(({ properties }) => properties);
});

describe("[zero.server] org circle agent model settings", () => {
  it.effect(
    "saves an available workspace model and captures the change",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* runInServerTransaction(
          orgServerMutators.setCircleAgentModel.effect({
            args: { provider: "OpenAICodex", modelId: "gpt-5.5", reasoningEffort: null },
            ctx: BRUNO_CTX,
          }),
        );

        expect(
          yield* db.circleAgentWorkspaceModel.findMany({
            where: { organizationId: REINTERSECT_ORG_ID },
            select: { provider: true, modelId: true, reasoningEffort: true },
          }),
        ).toStrictEqual([{ provider: "OpenAICodex", modelId: "gpt-5.5", reasoningEffort: null }]);
        expect(yield* settingEvents).toMatchObject([
          {
            scope: "workspace",
            setting: "model",
            provider: "OpenAICodex",
            model_id: "gpt-5.5",
            reasoning_effort: null,
            cleared: false,
          },
        ]);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "rejects a model or effort the admin can't use and records nothing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const unknownModel = yield* runInServerTransaction(
          orgServerMutators.setCircleAgentModel.effect({
            args: { provider: "OpenAICodex", modelId: "gpt-unknown", reasoningEffort: null },
            ctx: BRUNO_CTX,
          }),
        ).pipe(Effect.exit);
        const unsupportedEffort = yield* runInServerTransaction(
          orgServerMutators.setCircleAgentModel.effect({
            args: { provider: "OpenAICodex", modelId: "gpt-5.5", reasoningEffort: "high" },
            ctx: BRUNO_CTX,
          }),
        ).pipe(Effect.exit);

        expect(unknownModel).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: "This model isn't available on your subscription.",
            }),
          ),
        );
        expect(unsupportedEffort).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: "This model doesn't support the selected reasoning effort.",
            }),
          ),
        );
        expect(yield* db.circleAgentWorkspaceModel.count({})).toBe(0);
        expect(yield* settingEvents).toStrictEqual([]);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "rejects a member who isn't an owner or admin before looking up the model",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const notAdmin = yield* runMutator(orgServerMutators.setCircleAgentModel, {
          args: { provider: "OpenAICodex", modelId: "gpt-unknown", reasoningEffort: null },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(notAdmin).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: "Only workspace owners and admins can change the workspace model.",
            }),
          ),
        );
        expect(yield* db.circleAgentWorkspaceModel.count({})).toBe(0);
        expect(yield* settingEvents).toStrictEqual([]);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "captures a cleared model once and the winning provider choice",
    Effect.fn(
      function* () {
        yield* runInServerTransaction(
          orgServerMutators.setCircleAgentModel.effect({
            args: {
              provider: "AnthropicClaudeCode",
              modelId: "claude-opus-4-5",
              reasoningEffort: null,
            },
            ctx: BRUNO_CTX,
          }),
        );
        yield* Effect.forEach([1, 2], () =>
          runMutator(orgServerMutators.clearCircleAgentModel, {
            args: { provider: "AnthropicClaudeCode" },
            ctx: BRUNO_CTX,
          }),
        );
        yield* runMutator(orgServerMutators.setCircleAgentProvider, {
          args: { provider: "AnthropicClaudeCode" },
          ctx: BRUNO_CTX,
        });

        expect(yield* settingEvents).toMatchObject([
          { setting: "model", cleared: false, model_id: "claude-opus-4-5" },
          {
            scope: "workspace",
            setting: "model",
            provider: "AnthropicClaudeCode",
            model_id: "claude-opus-4-5",
            reasoning_effort: null,
            cleared: true,
          },
          {
            scope: "workspace",
            setting: "provider",
            provider: "AnthropicClaudeCode",
            model_id: null,
            reasoning_effort: null,
            cleared: false,
          },
        ]);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

describe("[zero.server] member circle agent model override", () => {
  it.effect(
    "saves the caller's available model, then captures one clear",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* runMutator(memberServerMutators.setCircleAgentModel, {
          args: {
            provider: "AnthropicClaudeCode",
            modelId: "claude-opus-4-5",
            reasoningEffort: null,
          },
          ctx: FABIA_CTX,
        });

        const saved = yield* db.circleAgentMemberModel.findUnique({
          where: { memberId: FABIA_MEMBER_ID },
          select: { provider: true, modelId: true },
        });

        yield* Effect.forEach([1, 2], () =>
          runMutator(memberServerMutators.clearCircleAgentModel, { args: {}, ctx: FABIA_CTX }),
        );

        expect(saved).toStrictEqual({
          provider: "AnthropicClaudeCode",
          modelId: "claude-opus-4-5",
        });
        expect(
          yield* db.circleAgentMemberModel.count({ where: { memberId: FABIA_MEMBER_ID } }),
        ).toBe(0);
        expect(yield* settingEvents).toMatchObject([
          {
            scope: "member",
            setting: "model",
            provider: "AnthropicClaudeCode",
            model_id: "claude-opus-4-5",
            cleared: false,
          },
          {
            scope: "member",
            setting: "model",
            provider: "AnthropicClaudeCode",
            model_id: "claude-opus-4-5",
            cleared: true,
          },
        ]);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "rejects a model the member can't use",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const result = yield* runMutator(memberServerMutators.setCircleAgentModel, {
          args: { provider: "OpenAICodex", modelId: "gpt-unknown", reasoningEffort: null },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: "This model isn't available on your subscription.",
            }),
          ),
        );
        expect(yield* db.circleAgentMemberModel.count({})).toBe(0);
        expect(yield* settingEvents).toStrictEqual([]);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

const seedPoolAccount = (provider: ModelProvider) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.thirdPartyModelAuth.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        connectedByMemberId: BRUNO_MEMBER_ID,
        provider,
        providerAccountId: `circle-agent-pool-${provider}`,
      },
    });
  });

describe("[zero.server] workspace circle agent model on the workspace pool", () => {
  it.effect(
    "saves a model a workspace subscription lists",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedPoolAccount("OpenAICodex");
        yield* runInServerTransaction(
          orgServerMutators.setCircleAgentModel.effect({
            args: { provider: "OpenAICodex", modelId: "gpt-5.5", reasoningEffort: null },
            ctx: BRUNO_CTX,
          }),
        );

        expect(
          yield* db.circleAgentWorkspaceModel.findMany({
            where: { organizationId: REINTERSECT_ORG_ID },
            select: { provider: true, modelId: true },
          }),
        ).toStrictEqual([{ provider: "OpenAICodex", modelId: "gpt-5.5" }]);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "rejects a model or effort the workspace subscriptions can't run",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedPoolAccount("OpenAICodex");

        const unknownModel = yield* runInServerTransaction(
          orgServerMutators.setCircleAgentModel.effect({
            args: { provider: "OpenAICodex", modelId: "gpt-unknown", reasoningEffort: null },
            ctx: BRUNO_CTX,
          }),
        ).pipe(Effect.exit);
        const unsupportedEffort = yield* runInServerTransaction(
          orgServerMutators.setCircleAgentModel.effect({
            args: { provider: "OpenAICodex", modelId: "gpt-5.5", reasoningEffort: "high" },
            ctx: BRUNO_CTX,
          }),
        ).pipe(Effect.exit);

        expect(unknownModel).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: "This model isn't available on the workspace's subscriptions.",
            }),
          ),
        );
        expect(unsupportedEffort).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: "This model doesn't support the selected reasoning effort.",
            }),
          ),
        );
        expect(yield* db.circleAgentWorkspaceModel.count({})).toBe(0);
        expect(yield* settingEvents).toStrictEqual([]);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "checks the admin's own models when the pool has no account for that provider",
    Effect.fn(
      function* () {
        yield* seedPoolAccount("AnthropicClaudeCode");

        const result = yield* runInServerTransaction(
          orgServerMutators.setCircleAgentModel.effect({
            args: { provider: "OpenAICodex", modelId: "gpt-unknown", reasoningEffort: null },
            ctx: BRUNO_CTX,
          }),
        ).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: "This model isn't available on your subscription.",
            }),
          ),
        );
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});
