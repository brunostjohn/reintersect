import type { AgentCodingSetupStage, VercelSandboxInstance } from "@reintersect/effect/services";
import type { RepositorySetupStatus } from "#ai/tools/coding/schemas";
import type { CodingWorkspaceCacheResult } from "./codingWorkspaceCache";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Clock, Duration, Effect, Ref, Schema } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingActionableError } from "#ai/tools/coding/errors";
import { markAgentTaskTerminal, updateAgentTaskSummary } from "#exports/services/agentTasks";
import {
  CodingWorkspaceSetup,
  CodingWorkspaceSetupError,
  type WorkspaceSetupStep,
} from "#services/codingWorkspaceSetup";
import { captureSetupFailed } from "./codingWorkspaceCacheAnalytics";
import { environmentFailure } from "./codingWorkspaceHelpers";
import {
  advanceSetupStepTimings,
  emptySetupStepTimings,
  setupProgressSummary,
  setupStepSignature,
} from "./codingWorkspaceSetupProgress";
import { SETUP_STEP_RESULT_OUTPUT_LIMIT } from "./codingWorkspaceTypes";

const SETUP_FAILURE_SUMMARY_OUTPUT_LIMIT = 2 * 1024;
const SETUP_READY_SUMMARY = "Toolchain and dependencies are ready.";
const SETUP_INTERRUPTED_SUMMARY = "Setup was interrupted when the turn was cancelled.";

const SETUP_STEP_MESSAGES: Readonly<Record<string, string>> = {
  "provision tool": "Repository setup couldn't install a tool this repository pins.",
  "install system packages":
    "Repository setup couldn't install the system packages this repository asks for.",
  "run toolchain setup": "Repository setup couldn't run the toolchain setup commands.",
  "start Docker": "Repository setup couldn't start Docker.",
  "pull Docker image": "Repository setup couldn't pull a Docker image.",
  "initialize workspace": "Repository setup couldn't run the workspace init commands.",
  "validate tools": "Repository setup couldn't confirm the required tools are installed.",
  "validate native pins":
    "Repository setup found a version that doesn't match the repository's pin.",
  "workspace setup": "Repository setup ran out of time.",
};

const setupStepMessage = (operation: string) =>
  SETUP_STEP_MESSAGES[operation] ?? "Repository setup didn't finish.";

const SETUP_STAGES: Readonly<Record<string, AgentCodingSetupStage>> = {
  "provision tool": "provision_tool",
  "install system packages": "install_system_packages",
  "run toolchain setup": "run_toolchain_setup",
  "start Docker": "start_docker",
  "pull Docker image": "pull_docker_image",
  "initialize workspace": "initialize_workspace",
  "validate tools": "validate_tools",
  "validate native pins": "validate_native_pins",
  "workspace setup": "workspace_setup",
};

const setupStage = (operation: string) => SETUP_STAGES[operation] ?? "other";

const setupFailure = (error: CodingWorkspaceSetupError) =>
  new CodingActionableError({
    code: "SETUP_FAILED",
    message:
      error.command === undefined
        ? error.message
        : `${setupStepMessage(error.operation)} This command failed: ${error.command}`,
    context: error.output,
    suggestedRecovery:
      "Read the setup output above, then fix reintersect.toml or the failing command and open the repository again.",
  });

export const streamedSetupStep = ({ command, output, state }: WorkspaceSetupStep) => ({
  command,
  output,
  state,
});

export const settledSetupStep = ({ command, output, state }: WorkspaceSetupStep) => ({
  command,
  output: output.slice(-SETUP_STEP_RESULT_OUTPUT_LIMIT),
  state,
});

const failureSummary = (error: CodingWorkspaceSetupError) => {
  const step = error.command ?? error.operation;
  const tail =
    error.output === undefined
      ? ""
      : ` Last output:\n${error.output.slice(-SETUP_FAILURE_SUMMARY_OUTPUT_LIMIT)}`;

  return `Setup failed at step "${step}".${tail}`;
};

const cacheSummary = (cache: ReadonlyArray<CodingWorkspaceCacheResult>) =>
  cache
    .map(
      (entry) =>
        `${entry.cacheName} ${entry.state}${entry.bytes === undefined ? "" : ` (${entry.bytes} bytes)`}`,
    )
    .join(", ");

interface CompletedSummaryOptions {
  readonly cache: ReadonlyArray<CodingWorkspaceCacheResult>;
  readonly durationMilliseconds: number;
  readonly stepCount: number;
  readonly warnings: ReadonlyArray<string>;
}

const completedSummary = ({
  cache,
  durationMilliseconds,
  stepCount,
  warnings,
}: CompletedSummaryOptions) => {
  const elapsed = Duration.format(Duration.millis(durationMilliseconds));
  const caches = cache.length === 0 ? "" : `; caches: ${cacheSummary(cache)}`;
  const noted = warnings.length === 0 ? "" : ` ${Array.dedupe(warnings).join(" ")}`;

  return `${stepCount} setup steps completed in ${elapsed}${caches}. ${SETUP_READY_SUMMARY}${noted}`;
};

export interface RepositorySetupTarget {
  readonly githubRepositoryId: string;
  readonly localPath: string;
}

export interface RunRepositorySetupOptions {
  readonly bypassCache: boolean;
  readonly onProgress?: (setup: RepositorySetupStatus) => Effect.Effect<void>;
  readonly repository: RepositorySetupTarget;
  readonly taskId: string;
  readonly wrapper: VercelSandboxInstance;
}

export const runRepositorySetup = Effect.fn("codingWorkspace.runRepositorySetup")(
  function* ({ bypassCache, onProgress, repository, taskId, wrapper }: RunRepositorySetupOptions) {
    const db = yield* PrismaService;
    const setup = yield* CodingWorkspaceSetup;
    const currentUser = yield* CurrentUser;
    const { conversationId } = yield* CodingConversationContext;

    const startedAt = yield* Clock.currentTimeMillis;
    const publishedSignature = yield* Ref.make("");
    const stepTimings = yield* Ref.make(emptySetupStepTimings);

    const publishProgress = (steps: ReadonlyArray<WorkspaceSetupStep>) =>
      Effect.gen(function* () {
        const signature = setupStepSignature(steps);
        const previous = yield* Ref.getAndSet(publishedSignature, signature);
        const now = yield* Clock.currentTimeMillis;

        const timings = yield* Ref.updateAndGet(stepTimings, (current) =>
          advanceSetupStepTimings({ now, steps, timings: current }),
        );

        yield* updateAgentTaskSummary({
          taskId,
          summary: setupProgressSummary({
            durationMilliseconds: now - startedAt,
            steps,
            timings,
          }),
        }).pipe(Effect.when(() => previous !== signature));
        yield* onProgress?.({
          taskId,
          state: "running",
          durationMilliseconds: now - startedAt,
          steps: steps.map(streamedSetupStep),
          warnings: [],
        }) ?? Effect.void;
      }).pipe(Effect.provideService(PrismaService, db), Effect.ignore);
    const result = yield* setup
      .prepare({
        bypassCache,
        repositoryId: repository.githubRepositoryId,
        repositoryPath: repository.localPath,
        sandbox: wrapper,
        workspaceId: currentUser.orgId,
        onProgress: publishProgress,
      })
      .pipe(
        Effect.catchIf(Schema.is(CodingWorkspaceSetupError), (error) =>
          captureSetupFailed({
            conversationId,
            repositoryId: repository.githubRepositoryId,
            failingStage: setupStage(error.operation),
          }).pipe(
            Effect.zipRight(
              markAgentTaskTerminal({
                taskId,
                state: "Failed",
                summary: failureSummary(error),
              }),
            ),
            Effect.zipRight(Effect.fail(setupFailure(error))),
          ),
        ),
      );
    const durationMilliseconds = (yield* Clock.currentTimeMillis) - startedAt;

    yield* markAgentTaskTerminal({
      taskId,
      state: "Completed",
      summary: completedSummary({
        cache: result.cache,
        durationMilliseconds,
        stepCount: result.steps.length,
        warnings: result.warnings,
      }),
    });

    return { ...result, durationMilliseconds };
  },
  environmentFailure("prepare the repository"),
  (effect, { taskId }) =>
    effect.pipe(
      Effect.onInterrupt(() =>
        markAgentTaskTerminal({
          taskId,
          state: "Cancelled",
          summary: SETUP_INTERRUPTED_SUMMARY,
        }).pipe(Effect.ignore),
      ),
    ),
);
