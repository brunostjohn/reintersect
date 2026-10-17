import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type { RepositorySetupStatus } from "#ai/tools/coding/schemas";
import { posix } from "node:path";
import { CurrentUser } from "@reintersect/effect/services";
import { Clock, Effect, Option } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { createAgentTask } from "#exports/services/agentTasks";
import { captureAgentTaskCompleted } from "./codingWorkspaceCacheAnalytics";
import { WORKSPACE_CONFIGURATION_FILENAME } from "./codingWorkspaceConfiguration";
import { environmentFailure } from "./codingWorkspaceHelpers";
import { runRepositorySetup, settledSetupStep } from "./codingWorkspaceRepositorySetup";

export interface CheckoutSetupOptions {
  readonly sandbox: VercelSandboxInstance;
  readonly repositoryId: string;
  readonly name: string;
  readonly path: string;
}

export const runCheckoutSetup = Effect.fn("codingWorkspace.runCheckoutSetup")(function* ({
  sandbox,
  repositoryId,
  name,
  path,
}: CheckoutSetupOptions) {
  const currentUser = yield* CurrentUser;
  const { conversationId } = yield* CodingConversationContext;

  const configured = yield* sandbox
    .readFile({ path: posix.join(path, WORKSPACE_CONFIGURATION_FILENAME) })
    .pipe(
      Effect.as(true),
      Effect.catchTag("VercelSandboxFileNotFoundError", () => Effect.succeed(false)),
    );

  if (!configured) return Option.none<RepositorySetupStatus>();

  const task = yield* createAgentTask({
    conversationId,
    kind: "RepositorySetup",
    description: `Set up ${name}`,
    initiatedByMemberId: currentUser.memberId,
    continuation: "Disabled",
    startedAt: new Date(yield* Clock.currentTimeMillis),
  });
  const result = yield* runRepositorySetup({
    bypassCache: false,
    repository: { githubRepositoryId: repositoryId, localPath: path },
    taskId: task.id,
    wrapper: sandbox,
  });

  yield* captureAgentTaskCompleted({
    conversationId,
    taskId: task.id,
    outcome: "completed",
    durationMilliseconds: result.durationMilliseconds,
    repositoryId,
    async: false,
  });

  return Option.some<RepositorySetupStatus>({
    taskId: task.id,
    state: "completed",
    durationMilliseconds: result.durationMilliseconds,
    steps: result.steps.map(settledSetupStep),
    warnings: result.warnings,
  });
}, environmentFailure("set up the repository"));
