import type { PrismaService } from "@reintersect/database";
import type { AnalyticsService, HostedRepositories, S3Service } from "@reintersect/effect/services";
import type { ToolSet } from "ai";
import type { CodingWorkspace } from "#services/codingWorkspace";
import type { LoadHostedRepositoryToolsOptions } from "./types";
import { effectToolkitToAiSdkToolset } from "@reintersect/effect/ai";
import {
  CurrentAiTrace,
  CurrentUser,
  childTraceContext,
  currentAiTrace,
} from "@reintersect/effect/services";
import { Effect, Option, Record, Scope } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { HostedRepositoryTurn } from "./context";
import { HostedRepositoryToolkitLive } from "./handlers";
import { HostedRepositoryToolkit } from "./tools";

type HostedRepositoryToolServices =
  | AnalyticsService
  | CodingWorkspace
  | HostedRepositories
  | PrismaService
  | S3Service;

export const loadHostedRepositoryTools = Effect.fn("ai.hostedRepositories.tools")(function* ({
  enabled,
  agentKind,
  user,
  coding,
  semaphore,
}: LoadHostedRepositoryToolsOptions) {
  const runtime = yield* Effect.runtime<HostedRepositoryToolServices>();
  const scope = yield* Effect.scope;

  if (!enabled) return Record.empty<string, ToolSet[string]>();

  const trace = yield* currentAiTrace;
  const tools = yield* effectToolkitToAiSdkToolset({
    toolkit: HostedRepositoryToolkit,
    transformToolEffect: (effect, { toolCallId }) =>
      semaphore.withPermits(1)(
        effect.pipe(
          Effect.provideService(HostedRepositoryTurn, { agentKind }),
          Effect.provideService(CurrentUser, user),
          Effect.provideService(CodingConversationContext, coding),
          Effect.provideService(Scope.Scope, scope),
          (traced) =>
            Option.match(trace, {
              onNone: () => traced,
              onSome: (current) =>
                Effect.provideService(
                  traced,
                  CurrentAiTrace,
                  childTraceContext(current, toolCallId),
                ),
            }),
        ),
      ),
    runtime,
  }).pipe(Effect.provide(HostedRepositoryToolkitLive));

  return tools as Record<string, ToolSet[string]>;
});
