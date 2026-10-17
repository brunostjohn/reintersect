import type { PrismaService } from "@reintersect/database";
import type {
  AnalyticsService,
  AppInteractiveDeliveries,
  HostedRepositories,
  IntegrationBlockAssetStore,
  IntegrationBlockUi,
  RedisClientService,
} from "@reintersect/effect/services";
import type { ToolSet } from "ai";
import type { LoadAppBuilderToolsOptions } from "./types";
import { effectToolkitToAiSdkToolset } from "@reintersect/effect/ai";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Option, Record } from "effect";
import { appBuilderEnabled } from "./access";
import { AppBuilderTurn } from "./context";
import { AppBuilderToolkitLive } from "./handlers";
import { APP_BUILDER_INSTRUCTIONS } from "./instructions";
import { AppBuilderToolkit } from "./tools";
import { withTryApproval } from "./tryApproval";

type AppBuilderToolServices =
  | PrismaService
  | AnalyticsService
  | HostedRepositories
  | RedisClientService
  | AppInteractiveDeliveries
  | IntegrationBlockUi
  | IntegrationBlockAssetStore;

export const APP_BUILDER_DISABLED = {
  enabled: false,
  tools: Record.empty<string, ToolSet[string]>(),
  instructions: Option.none<string>(),
};

export const loadAppBuilderTools = Effect.fn("ai.appBuilder.tools")(function* (
  turn: LoadAppBuilderToolsOptions,
) {
  const runtime = yield* Effect.runtime<AppBuilderToolServices>();

  if (!(yield* appBuilderEnabled(turn))) return APP_BUILDER_DISABLED;

  const tools = yield* effectToolkitToAiSdkToolset({
    toolkit: AppBuilderToolkit,
    transformToolEffect: (effect) =>
      effect.pipe(
        Effect.provideService(AppBuilderTurn, turn),
        Effect.provideService(CurrentUser, turn.user),
      ),
    runtime,
  }).pipe(Effect.provide(AppBuilderToolkitLive));
  const tryAppPreview = yield* withTryApproval({ tool: tools.TryAppPreview, turn });

  return {
    enabled: true,
    tools: { ...(tools as Record<string, ToolSet[string]>), TryAppPreview: tryAppPreview },
    instructions: Option.some(APP_BUILDER_INSTRUCTIONS),
  };
});
