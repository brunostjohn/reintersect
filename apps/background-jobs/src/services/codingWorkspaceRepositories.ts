import type { MemberAgentConversationCodingRepository } from "@reintersect/database";
import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type {
  GitDiffMode,
  GitDiffResult,
  OpenedRepository,
  RepositorySetupStatus,
} from "#ai/tools/coding/schemas";
import type { OpenRepositoryOptions, RepositoryOptions } from "./codingWorkspaceTypes";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { redactSecrets } from "@reintersect/effect/utils";
import { Clock, Effect, Match, Option } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingEnvironmentUnavailableError } from "#ai/tools/coding/errors";
import { createAgentTask, markAgentTaskTerminal } from "#exports/services/agentTasks";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import { GithubCoding } from "#services/githubCoding";
import {
  captureAgentTaskCompleted,
  captureCacheBypassChanged,
  captureRepositoryOpened,
} from "./codingWorkspaceCacheAnalytics";
import {
  EMPTY_TREE_SHA,
  emptyRepositoryField,
  workingBranch,
} from "./codingWorkspaceEmptyRepository";
import {
  claimHandedBranch,
  continuedField,
  continueOpenRepository,
  missingBranchChoice,
  resolveRepositoryClaim,
} from "./codingWorkspaceHandedBranch";
import { environmentFailure, fileChangeSet, shellQuote } from "./codingWorkspaceHelpers";
import { newBranchChoice, switchToNewBranch } from "./codingWorkspaceNewBranch";
import {
  claimRepositoryBranch,
  cloneRepository,
  REPOSITORIES_PATH,
} from "./codingWorkspaceRepositoryClone";
import { assertRepositoryAccess, repository } from "./codingWorkspaceRepositoryResolution";
import { runRepositorySetup, settledSetupStep } from "./codingWorkspaceRepositorySetup";
import { sandbox } from "./codingWorkspaceSandbox";

const branchDiffCommand = (baseSha: string | null) =>
  baseSha === null
    ? `git rev-parse --verify --quiet HEAD >/dev/null || exit 0; git diff --no-ext-diff --binary ${EMPTY_TREE_SHA} HEAD -- .`
    : `git diff --no-ext-diff --binary ${shellQuote(baseSha)} HEAD -- .`;

const diffCommand = (mode: GitDiffMode, baseSha: string | null) =>
  Match.value(mode).pipe(
    Match.when(
      "working-tree",
      () =>
        "git add --intent-to-add --all >/dev/null 2>&1; git diff --no-ext-diff --binary -- .; code=$?; git reset --quiet -- . >/dev/null 2>&1; exit $code",
    ),
    Match.when("staged", () => "git diff --cached --no-ext-diff --binary -- ."),
    Match.when("branch", () => branchDiffCommand(baseSha)),
    Match.exhaustive,
  );

const SETUP_SCHEDULING_FAILED_SUMMARY = "Repository setup couldn't be scheduled.";

const runningSetup = (taskId: string) =>
  ({
    taskId,
    state: "running",
    durationMilliseconds: 0,
    steps: [],
    warnings: [],
  }) satisfies RepositorySetupStatus;

const setupSchedulingFailed = (taskId: string) =>
  markAgentTaskTerminal({
    taskId,
    state: "Failed",
    summary: SETUP_SCHEDULING_FAILED_SUMMARY,
  }).pipe(
    Effect.ignore,
    Effect.zipRight(
      Effect.fail(
        new CodingEnvironmentUnavailableError({
          message: "The repository was cloned but its setup couldn't be scheduled.",
          suggestedRecovery: "Call OpenRepository again.",
        }),
      ),
    ),
  );

interface ScheduleRepositorySetupOptions {
  readonly bypassCache: boolean;
  readonly repositoryId: string;
  readonly taskId: string;
}

const scheduleRepositorySetup = Effect.fn("codingWorkspace.scheduleRepositorySetup")(function* ({
  bypassCache,
  repositoryId,
  taskId,
}: ScheduleRepositorySetupOptions) {
  const currentUser = yield* CurrentUser;
  const { conversationId } = yield* CodingConversationContext;
  const scheduling = yield* Effect.serviceOption(CodingRuntimeScheduling);

  yield* Option.match(scheduling, {
    onNone: () => setupSchedulingFailed(taskId),
    onSome: (service) =>
      service
        .scheduleRepositorySetup({
          conversationId,
          repositoryId,
          taskId,
          bypassCache,
          memberId: currentUser.memberId,
          orgId: currentUser.orgId,
          userId: currentUser.userId,
        })
        .pipe(Effect.catchAll(() => setupSchedulingFailed(taskId))),
  });
});

interface PrepareRepositoryOptions {
  readonly cacheBypassed: boolean;
  readonly onSetupProgress?: (setup: RepositorySetupStatus) => Effect.Effect<void>;
  readonly opened: OpenedRepository;
  readonly repository: MemberAgentConversationCodingRepository;
  readonly setupAsync: boolean;
  readonly wrapper: VercelSandboxInstance;
}

const prepareRepository = Effect.fn("codingWorkspace.prepareRepository")(function* ({
  cacheBypassed,
  onSetupProgress,
  opened,
  repository: repositoryRow,
  setupAsync,
  wrapper,
}: PrepareRepositoryOptions) {
  const currentUser = yield* CurrentUser;
  const { conversationId } = yield* CodingConversationContext;

  const startedAt = new Date(yield* Clock.currentTimeMillis);
  const task = yield* createAgentTask({
    conversationId,
    kind: "RepositorySetup",
    description: `Set up ${opened.fullName}`,
    initiatedByMemberId: currentUser.memberId,
    repositoryId: repositoryRow.id,
    continuation: setupAsync ? "AwaitingCompletion" : "Disabled",
    startedAt,
  });

  if (setupAsync) {
    yield* scheduleRepositorySetup({
      bypassCache: cacheBypassed,
      repositoryId: repositoryRow.githubRepositoryId,
      taskId: task.id,
    });
    yield* captureRepositoryOpened({
      conversationId,
      repositoryId: repositoryRow.githubRepositoryId,
      empty: repositoryRow.baseSha === null,
      setupAsync: true,
    });

    return { ...opened, cache: [], setup: runningSetup(task.id) } satisfies OpenedRepository;
  }

  const result = yield* runRepositorySetup({
    bypassCache: cacheBypassed,
    onProgress: onSetupProgress,
    repository: repositoryRow,
    taskId: task.id,
    wrapper,
  });

  yield* captureRepositoryOpened({
    conversationId,
    repositoryId: repositoryRow.githubRepositoryId,
    empty: repositoryRow.baseSha === null,
    setupAsync: false,
    setupDurationMilliseconds: result.durationMilliseconds,
    setupWarningCount: result.warnings.length,
  });
  yield* captureAgentTaskCompleted({
    conversationId,
    taskId: task.id,
    outcome: "completed",
    durationMilliseconds: result.durationMilliseconds,
    repositoryId: repositoryRow.githubRepositoryId,
    async: false,
  });

  return {
    ...opened,
    cache: result.cache,
    setup: {
      taskId: task.id,
      state: "completed",
      durationMilliseconds: result.durationMilliseconds,
      steps: result.steps.map(settledSetupStep),
      warnings: result.warnings,
    },
  } satisfies OpenedRepository;
});

export const diff = Effect.fn("codingWorkspace.diff")(function* (
  options: RepositoryOptions & { readonly mode?: GitDiffMode },
) {
  const mode = options.mode ?? "working-tree";
  const opened = yield* repository(options);
  const response = yield* opened.sandbox
    .executeCommand({
      cwd: opened.repo.localPath,
      command: diffCommand(mode, opened.repo.baseSha),
    })
    .pipe(environmentFailure("read the repository diff"));
  if (response.exitCode !== 0) {
    return yield* new CodingEnvironmentUnavailableError({
      message: "The coding environment couldn't read the repository diff.",
    });
  }

  return {
    ...fileChangeSet(response.stdout),
    mode,
    baseSha: mode === "branch" ? (opened.repo.baseSha ?? undefined) : undefined,
  } satisfies GitDiffResult;
});

export const listRepositories = Effect.fn("codingWorkspace.listRepositories")(function* () {
  const currentUser = yield* CurrentUser;
  const github = yield* GithubCoding;

  return yield* github.listRepositories(currentUser.orgId).pipe(
    Effect.map((repositories) => ({ repositories, source: "github" as const })),
    Effect.catchTag("CodingGithubUnavailableError", (failure) =>
      Effect.if(failure.code === "GITHUB_NOT_CONNECTED", {
        onTrue: () => Effect.fail(failure),
        onFalse: () =>
          Effect.flatMap(
            github.cachedRepositories(currentUser.orgId),
            Option.match({
              onNone: () => Effect.fail(failure),
              onSome: (repositories) => Effect.succeed({ repositories, source: "cache" as const }),
            }),
          ),
      }),
    ),
  );
});

export const openRepository = Effect.fn("codingWorkspace.openRepository")(function* (
  {
    repositoryId,
    branchName,
    startNewBranch = false,
    continueBranch,
    pullRequest,
    bypassCache,
    async: setupAsync = true,
  }: OpenRepositoryOptions,
  onSetupProgress?: (setup: RepositorySetupStatus) => Effect.Effect<void>,
) {
  const db = yield* PrismaService;
  const { conversationId } = yield* CodingConversationContext;

  const newBranch = yield* newBranchChoice({
    startNewBranch,
    branchName,
    continueBranch,
    pullRequest,
  });
  const { row, wrapper } = yield* sandbox();
  const existing = yield* db.memberAgentConversationCodingRepository.findUnique({
    where: {
      sandboxId_githubRepositoryId: {
        sandboxId: row.id,
        githubRepositoryId: repositoryId,
      },
    },
  });

  if (existing !== null) {
    yield* assertRepositoryAccess(repositoryId);

    const claimed = yield* Option.match(newBranch, {
      onSome: (requested) => switchToNewBranch({ existing, branchName: requested, wrapper }),
      onNone: () => continueOpenRepository({ existing, continueBranch, pullRequest, wrapper }),
    });
    const cacheBypassed = bypassCache ?? claimed.cacheBypassed;
    if (bypassCache !== undefined) {
      const updated = yield* db.memberAgentConversationCodingRepository.updateMany({
        where: { id: claimed.id, cacheBypassed: { not: bypassCache } },
        data: { cacheBypassed: bypassCache },
      });
      if (updated.count > 0) {
        yield* captureCacheBypassChanged({ conversationId, repositoryId, cacheBypassed });
      }
    }

    const opened = {
      repositoryId,
      fullName: `${claimed.owner}/${claimed.name}`,
      defaultBranch: claimed.defaultBranch,
      branch:
        claimed.baseSha === null
          ? claimed.defaultBranch
          : (claimed.branchName ?? branchName ?? claimed.defaultBranch),
      workDir: redactSecrets(claimed.localPath),
      alreadyOpen: true,
      ...continuedField(claimed),
      ...emptyRepositoryField(claimed),
      cacheBypassed,
      cache: [],
    } satisfies OpenedRepository;
    const latestSetup = yield* db.memberAgentConversationTask.findFirst({
      where: { repositoryId: claimed.id, kind: "RepositorySetup" },
      orderBy: { startedAt: "desc" },
      select: { id: true, state: true },
    });

    if (latestSetup?.state === "Running") {
      return { ...opened, setup: runningSetup(latestSetup.id) } satisfies OpenedRepository;
    }
    if (latestSetup?.state === "Completed") return opened;

    return yield* prepareRepository({
      cacheBypassed,
      onSetupProgress,
      opened,
      repository: claimed,
      setupAsync,
      wrapper,
    });
  }

  const { access, handed } = yield* resolveRepositoryClaim({
    repositoryId,
    continueBranch,
    pullRequest,
  });
  const plan = yield* Option.match(handed, {
    onSome: (handedOne) => Effect.succeed({ _tag: "Handed" as const, handed: handedOne }),
    onNone: () =>
      Option.match(Option.fromNullable(branchName), {
        onNone: () => Effect.fail(missingBranchChoice),
        onSome: (requested) => Effect.succeed({ _tag: "Created" as const, branchName: requested }),
      }),
  });
  const localPath = `${REPOSITORIES_PATH}/${access.repository.owner}-${access.repository.name}`;
  const claim = {
    access,
    bypassCache: bypassCache ?? false,
    localPath,
    sandboxId: row.id,
    wrapper,
  };

  const { empty } = yield* cloneRepository({ access, localPath, wrapper });

  const created = yield* Match.valueTags(plan, {
    Handed: ({ handed: handedOne }) => claimHandedBranch({ ...claim, handed: handedOne }),
    Created: ({ branchName: requested }) =>
      claimRepositoryBranch({ ...claim, branchName: requested, empty }),
  });

  yield* captureCacheBypassChanged({ conversationId, repositoryId, cacheBypassed: true }).pipe(
    Effect.when(() => created.cacheBypassed),
  );

  return yield* prepareRepository({
    cacheBypassed: created.cacheBypassed,
    onSetupProgress,
    opened: {
      repositoryId,
      fullName: access.repository.fullName,
      defaultBranch: created.defaultBranch,
      branch: workingBranch(created),
      workDir: redactSecrets(localPath),
      ...continuedField(created),
      ...emptyRepositoryField(created),
      cacheBypassed: created.cacheBypassed,
      cache: [],
    },
    repository: created,
    setupAsync,
    wrapper,
  });
});
