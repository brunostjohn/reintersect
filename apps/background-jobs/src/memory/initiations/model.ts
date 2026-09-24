import type { ModelProvider } from "@reintersect/database";
import type { ReasoningEffort } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { Effect, Option, pipe } from "effect";
import { resolveSubscriptionRoute } from "#memory/route";

export interface InitiationModel {
  readonly modelId: string;
  readonly modelProvider: ModelProvider;
  readonly reasoningEffort: ReasoningEffort | undefined;
}

export interface InitiationModelOptions {
  readonly memberId: string;
  readonly organizationId: string;
  readonly userId: string;
}

export const initiationModel = Effect.fn("memory.initiations.model")(function* ({
  memberId,
  organizationId,
  userId,
}: InitiationModelOptions) {
  const db = yield* PrismaService;

  const newest = yield* db.memberAgentConversation
    .findFirst({
      orderBy: { lastMessageAt: "desc" },
      select: { modelId: true, modelProvider: true, reasoningEffort: true },
      where: {
        memberId,
        organizationId,
        deletedAt: null,
        modelId: { not: null },
        modelProvider: { not: null },
      },
    })
    .pipe(Effect.map(Option.fromNullable));
  const fromConversation = Option.flatMap(newest, ({ modelId, modelProvider, reasoningEffort }) =>
    pipe(
      Option.all({
        modelId: Option.fromNullable(modelId),
        modelProvider: Option.fromNullable(modelProvider),
      }),
      Option.map(
        (model): InitiationModel => ({ ...model, reasoningEffort: reasoningEffort ?? undefined }),
      ),
    ),
  );

  if (Option.isSome(fromConversation)) return fromConversation;

  const { route } = yield* resolveSubscriptionRoute({
    turnModelId: undefined,
    turnProvider: undefined,
    userId,
  });

  return route.kind === "subscription"
    ? Option.some<InitiationModel>({
        modelId: route.model.id,
        modelProvider: route.modelProvider,
        reasoningEffort: route.reasoningEffort,
      })
    : Option.none<InitiationModel>();
});
