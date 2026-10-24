import { ConversationType, PrismaService } from "@reintersect/database";
import { HARNESS_MODEL_PROVIDER } from "@reintersect/effect/schema";
import {
  agentHarnessesEnabled,
  CredentialOwner,
  validateModelSelection,
} from "@reintersect/effect/services";
import { Effect, Match, Option } from "effect";
import { type InitiationModel, initiationModel } from "#memory/initiations/model";
import { providerRoute } from "#memory/route";
import { circleAgentModelGap } from "./model";
import {
  AgentRunAgentUnavailableError,
  type AgentRunAgentUnavailableReason,
  AgentRunModelUnavailableError,
  type AgentWriteMember,
  type CircleRunAgent,
} from "./writeTypes";

const reintersectRunModel = Effect.fn("circleAgent.circleRunModel")(function* ({
  memberId,
  orgId,
  userId,
}: AgentWriteMember) {
  const found = yield* initiationModel({ memberId, organizationId: orgId, userId });
  const model = yield* Option.match(found, {
    onNone: () => Effect.fail(new AgentRunModelUnavailableError({ memberId, reason: "no_model" })),
    onSome: Effect.succeed,
  });

  yield* validateModelSelection({ ...model, owner: CredentialOwner.User({ userId }) }).pipe(
    Effect.catchTags({
      ModelCredentialsMissingError: () =>
        new AgentRunModelUnavailableError({ memberId, reason: "credentials_missing" }),
      ModelNotAvailableError: () =>
        new AgentRunModelUnavailableError({ memberId, reason: "model_not_available" }),
      ReasoningEffortUnsupportedError: () =>
        new AgentRunModelUnavailableError({ memberId, reason: "reasoning_effort_unsupported" }),
    }),
  );

  return model;
});

interface AgentRunModelOptions {
  readonly member: AgentWriteMember;
  readonly agent: CircleRunAgent;
}

const agentUnavailable = (
  { member, agent }: AgentRunModelOptions,
  reason: AgentRunAgentUnavailableReason,
) => new AgentRunAgentUnavailableError({ memberId: member.memberId, agent, reason });

const rememberedAgentModel = Effect.fn("circleAgent.runModel.remembered")(function* ({
  member,
  agent,
}: AgentRunModelOptions) {
  const db = yield* PrismaService;

  const modelProvider = HARNESS_MODEL_PROVIDER[agent];
  const newest = yield* db.memberAgentConversation
    .findFirst({
      orderBy: { lastMessageAt: "desc" },
      select: { modelId: true, reasoningEffort: true },
      where: {
        memberId: member.memberId,
        organizationId: member.orgId,
        deletedAt: null,
        modelProvider,
        modelId: { not: null },
      },
    })
    .pipe(Effect.map(Option.fromNullable));

  return Option.flatMap(newest, ({ modelId, reasoningEffort }) =>
    Option.map(
      Option.fromNullable(modelId),
      (id): InitiationModel => ({
        modelId: id,
        modelProvider,
        reasoningEffort: reasoningEffort ?? undefined,
      }),
    ),
  );
});

const defaultAgentModel = Effect.fn("circleAgent.runModel.default")(function* (
  options: AgentRunModelOptions,
) {
  const modelProvider = HARNESS_MODEL_PROVIDER[options.agent];
  const { route, fallbackReason } = yield* providerRoute({
    provider: modelProvider,
    turnModelId: undefined,
    userId: options.member.userId,
  });

  if (route.kind !== "subscription")
    return yield* agentUnavailable(
      options,
      fallbackReason === "credentials_missing" ? "not_connected" : "model_unavailable",
    );

  return {
    modelId: route.model.id,
    modelProvider,
    reasoningEffort: route.reasoningEffort,
  } satisfies InitiationModel;
});

const namedAgentRunModel = Effect.fn("circleAgent.runModel.named")(function* (
  options: AgentRunModelOptions,
) {
  const { member, agent } = options;

  if (!(yield* agentHarnessesEnabled({ orgId: member.orgId, userId: member.userId })))
    return yield* agentUnavailable(options, "not_enabled");

  const gap = yield* circleAgentModelGap({
    owner: CredentialOwner.User({ userId: member.userId }),
    provider: HARNESS_MODEL_PROVIDER[agent],
  });

  if (gap === "stale") return yield* agentUnavailable(options, "signed_out");

  const remembered = yield* rememberedAgentModel(options);
  const model = yield* Option.match(remembered, {
    onSome: Effect.succeed,
    onNone: () => defaultAgentModel(options),
  });

  yield* validateModelSelection({
    ...model,
    owner: CredentialOwner.User({ userId: member.userId }),
  }).pipe(
    Effect.catchTags({
      ModelCredentialsMissingError: () => agentUnavailable(options, "not_connected"),
      ModelNotAvailableError: () => agentUnavailable(options, "model_unavailable"),
      ReasoningEffortUnsupportedError: () => agentUnavailable(options, "model_unavailable"),
    }),
  );

  return model;
});

export interface CircleRunModelOptions {
  readonly member: AgentWriteMember;
  readonly agent: ConversationType;
}

export const circleRunModel = ({ member, agent }: CircleRunModelOptions) =>
  Match.value(agent).pipe(
    Match.when(ConversationType.reintersect, () => reintersectRunModel(member)),
    Match.orElse((named) => namedAgentRunModel({ member, agent: named })),
  );
