import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { orgQueries } from "#queries/orgs";
import { personQueries } from "#queries/people";

const BRUNO_CTX = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const FABIA_CTX = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const seedModelSettings = Effect.fn("test.seedModelSettings")(function* () {
  const db = yield* PrismaService;

  yield* db.organization.update({
    where: { id: REINTERSECT_ORG_ID },
    data: { circleAgentProvider: "OpenAICodex" },
  });
  yield* db.circleAgentWorkspaceModel.createMany({
    data: [
      { organizationId: REINTERSECT_ORG_ID, provider: "OpenAICodex", modelId: "gpt-5.5" },
      {
        organizationId: REINTERSECT_ORG_ID,
        provider: "AnthropicClaudeCode",
        modelId: "claude-opus-4-5",
        reasoningEffort: "high",
      },
      { organizationId: SANDBOX_ORG_ID, provider: "OpenAICodex", modelId: "gpt-other" },
    ],
  });
  yield* db.circleAgentMemberModel.createMany({
    data: [
      { memberId: BRUNO_MEMBER_ID, provider: "OpenAICodex", modelId: "gpt-5.5" },
      {
        memberId: FABIA_MEMBER_ID,
        provider: "AnthropicClaudeCode",
        modelId: "claude-opus-4-5",
        reasoningEffort: "medium",
      },
    ],
  });
});

describe("orgs.circleAgentModels", () => {
  it.effect(
    "gives any workspace member the workspace defaults and the winning provider",
    Effect.fn(
      function* () {
        yield* seedModelSettings();

        const settings = yield* runZQL(
          orgQueries.circleAgentModels.fn({ args: undefined, ctx: FABIA_CTX }),
        );

        expect(settings?.id).toBe(REINTERSECT_ORG_ID);
        expect(settings?.circleAgentProvider).toBe("OpenAICodex");
        expect(settings?.circleAgentModels).toHaveLength(2);
        expect(settings?.circleAgentModels).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              provider: "AnthropicClaudeCode",
              modelId: "claude-opus-4-5",
              reasoningEffort: "high",
            }),
            expect.objectContaining({
              provider: "OpenAICodex",
              modelId: "gpt-5.5",
              reasoningEffort: null,
            }),
          ]),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "returns nothing for a session that isn't an active member",
    Effect.fn(
      function* () {
        yield* seedModelSettings();

        const settings = yield* runZQL(
          orgQueries.circleAgentModels.fn({
            args: undefined,
            ctx: { ...FABIA_CTX, userId: BRUNO_USER_ID },
          }),
        );

        expect(settings).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("people.myCircleAgentModel", () => {
  it.effect(
    "returns only the caller's own override",
    Effect.fn(
      function* () {
        yield* seedModelSettings();

        const fabia = yield* runZQL(
          personQueries.myCircleAgentModel.fn({ args: undefined, ctx: FABIA_CTX }),
        );
        const bruno = yield* runZQL(
          personQueries.myCircleAgentModel.fn({ args: undefined, ctx: BRUNO_CTX }),
        );

        expect(fabia).toMatchObject({
          memberId: FABIA_MEMBER_ID,
          provider: "AnthropicClaudeCode",
          modelId: "claude-opus-4-5",
          reasoningEffort: "medium",
        });
        expect(bruno).toMatchObject({ memberId: BRUNO_MEMBER_ID, modelId: "gpt-5.5" });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "returns nothing when the caller has no override or the session doesn't match",
    Effect.fn(
      function* () {
        const empty = yield* runZQL(
          personQueries.myCircleAgentModel.fn({ args: undefined, ctx: FABIA_CTX }),
        );

        yield* seedModelSettings();

        const mismatched = yield* runZQL(
          personQueries.myCircleAgentModel.fn({
            args: undefined,
            ctx: { ...FABIA_CTX, userId: BRUNO_USER_ID },
          }),
        );

        expect(empty).toBeUndefined();
        expect(mismatched).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
