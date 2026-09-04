import type { AgentCodingSetupStage } from "@reintersect/effect/services";
import type { GitDiffMode, GitDiffResult, OpenedRepository } from "#ai/tools/coding/schemas";
import type { FileOptions, OpenRepositoryOptions, RepositoryOptions } from "./codingWorkspaceTypes";
import { Buffer } from "node:buffer";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Clock, Effect, Match, Option, Ref, Schema } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import {
  CodingActionableError,
  CodingEnvironmentUnavailableError,
  CodingPathRejectedError,
  CodingRepositoryNotOpenError,
} from "#ai/tools/coding/errors";
import {
  CodingWorkspaceSetup,
  CodingWorkspaceSetupError,
  type WorkspaceSetupStep,
} from "#services/codingWorkspaceSetup";
import { GithubCoding } from "#services/githubCoding";
import {
  environmentFailure,
  fileChangeSet,
  shellQuote,
  validatePath,
  visibleRuntimeText,
} from "./codingWorkspaceHelpers";
import { sandbox } from "./codingWorkspaceSandbox";
import {
  CodingRepositoryAccessCache,
  SANDBOX_WORKSPACE_DIR,
  SETUP_STEP_RESULT_OUTPUT_LIMIT,
} from "./codingWorkspaceTypes";

const diffCommand = (mode: GitDiffMode, baseSha: string) =>
  Match.value(mode).pipe(
    Match.when(
      "working-tree",
      () =>
        "git add --intent-to-add --all >/dev/null 2>&1; git diff --no-ext-diff --binary -- .; code=$?; git reset --quiet -- . >/dev/null 2>&1; exit $code",
    ),
    Match.when("staged", () => "git diff --cached --no-ext-diff --binary -- ."),
    Match.when("branch", () => `git diff --no-ext-diff --binary ${shellQuote(baseSha)} HEAD -- .`),
    Match.exhaustive,
  );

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

interface CaptureSetupFailedOptions {
  readonly conversationId: string;
  readonly repositoryId: string;
  readonly failingStage: AgentCodingSetupStage;
}

const captureSetupFailed = Effect.fn("codingWorkspace.captureSetupFailed")(
  function* (options: CaptureSetupFailedOptions) {
    const analytics = yield* AnalyticsService;
    const { memberId, orgId, userId } = yield* CurrentUser;

    yield* analytics.forSubject({ memberId, orgId, userId }).capture("agent_coding_setup_failed", {
      conversation_id: options.conversationId,
      repository_id: options.repositoryId,
      failing_stage: options.failingStage,
    });
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Failed to record analytics for a repository setup failure", { cause }),
  ),
);

interface CaptureRepositoryOpenedOptions {
  readonly conversationId: string;
  readonly repositoryId: string;
  readonly repositoryFullName: string;
  readonly branchName: string;
  readonly setupDurationMilliseconds: number;
  readonly setupWarningCount: number;
}

const captureRepositoryOpened = Effect.fn("codingWorkspace.captureRepositoryOpened")(
  function* (options: CaptureRepositoryOpenedOptions) {
    const analytics = yield* AnalyticsService;
    const { memberId, orgId, userId } = yield* CurrentUser;

    yield* analytics
      .forSubject({ memberId, orgId, userId })
      .capture("agent_coding_repository_opened", {
        conversation_id: options.conversationId,
        repository_id: options.repositoryId,
        repository_full_name: options.repositoryFullName,
        branch_name: options.branchName,
        setup_duration_ms: options.setupDurationMilliseconds,
        setup_warning_count: options.setupWarningCount,
      });
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Failed to record analytics for an opened repository", { cause }),
  ),
);

const streamedSetupStep = ({ command, output, state }: WorkspaceSetupStep) => ({
  command,
  output,
  state,
});

const settledSetupStep = ({ command, output, state }: WorkspaceSetupStep) => ({
  command,
  output: output.slice(-SETUP_STEP_RESULT_OUTPUT_LIMIT),
  state,
});

const assertRepositoryAccess = Effect.fn("codingWorkspace.assertRepositoryAccess")(function* (
  repositoryId: string,
) {
  const { conversationId } = yield* CodingConversationContext;
  const currentUser = yield* CurrentUser;
  const github = yield* GithubCoding;
  const accessCache = yield* Effect.serviceOption(CodingRepositoryAccessCache);

  const revalidated = yield* Option.match(accessCache, {
    onNone: () => Effect.succeed(false),
    onSome: (cache) =>
      Ref.get(cache).pipe(
        Effect.map((current) => current.get(conversationId)?.has(repositoryId) === true),
      ),
  });
  if (revalidated) return;

  yield* github.accessRepository({ orgId: currentUser.orgId, repositoryId });

  yield* Option.match(accessCache, {
    onNone: () => Effect.void,
    onSome: (cache) =>
      Ref.update(cache, (current) => {
        const updated = new Map(current);
        updated.set(
          conversationId,
          new Set([...(current.get(conversationId) ?? []), repositoryId]),
        );

        return updated;
      }),
  });
});

export const repository = Effect.fn("codingWorkspace.repository")(function* (
  options: RepositoryOptions,
  touchTurn = true,
) {
  const db = yield* PrismaService;
  const { row, wrapper } = yield* sandbox({ touchTurn });
  const found = yield* db.memberAgentConversationCodingRepository.findUnique({
    where: {
      sandboxId_githubRepositoryId: {
        sandboxId: row.id,
        githubRepositoryId: options.repositoryId,
      },
    },
  });

  return yield* Option.match(Option.fromNullable(found), {
    onNone: () =>
      Effect.fail(
        new CodingRepositoryNotOpenError({
          repositoryId: options.repositoryId,
          message: "Open the repository before working with its files.",
        }),
      ),
    onSome: (repo) =>
      assertRepositoryAccess(options.repositoryId).pipe(Effect.as({ repo, sandbox: wrapper })),
  });
});

export const repositoryPath = Effect.fn("codingWorkspace.repositoryPath")(function* (
  options: FileOptions,
) {
  const relative = yield* validatePath(options.path);
  const opened = yield* repository(options);
  const absolute =
    relative === "." ? opened.repo.localPath : `${opened.repo.localPath}/${relative}`;
  const resolved = yield* opened.sandbox
    .executeCommand({
      command: `realpath -m -- ${shellQuote(absolute)}`,
    })
    .pipe(environmentFailure("check a file path"));
  if (resolved.exitCode !== 0) {
    return yield* new CodingEnvironmentUnavailableError({
      message: "The coding environment couldn't check a file path.",
    });
  }
  const canonical = resolved.stdout.trim();

  if (canonical !== opened.repo.localPath && !canonical.startsWith(`${opened.repo.localPath}/`)) {
    return yield* new CodingPathRejectedError({
      path: options.path,
      message: "The path resolves outside the open repository.",
    });
  }

  return { ...opened, absolute, canonical, relative };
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
    baseSha: mode === "branch" ? opened.repo.baseSha : undefined,
  } satisfies GitDiffResult;
});

export const listRepositories = Effect.fn("codingWorkspace.listRepositories")(function* () {
  const currentUser = yield* CurrentUser;
  const github = yield* GithubCoding;

  return yield* github.listRepositories(currentUser.orgId);
});

export const openRepository = Effect.fn("codingWorkspace.openRepository")(function* (
  { repositoryId, branchName }: OpenRepositoryOptions,
  onSetupProgress?: (setup: NonNullable<OpenedRepository["setup"]>) => Effect.Effect<void>,
) {
  const db = yield* PrismaService;
  const github = yield* GithubCoding;
  const currentUser = yield* CurrentUser;
  const setup = yield* CodingWorkspaceSetup;
  const { conversationId } = yield* CodingConversationContext;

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

    return {
      repositoryId,
      fullName: `${existing.owner}/${existing.name}`,
      defaultBranch: existing.defaultBranch,
      branch: existing.branchName ?? branchName,
      workDir: visibleRuntimeText(existing.localPath),
      alreadyOpen: true,
    } satisfies OpenedRepository;
  }

  const access = yield* github.accessRepository({ orgId: currentUser.orgId, repositoryId });
  const setupStartedAt = yield* Clock.currentTimeMillis;
  const repositoriesPath = `${SANDBOX_WORKSPACE_DIR}/repositories`;
  const localPath = `${repositoriesPath}/${access.repository.owner}-${access.repository.name}`;
  yield* wrapper.executeCommand({
    command: `mkdir -p -- ${shellQuote(repositoriesPath)}`,
  });
  yield* wrapper.deleteFile({ path: localPath, recursive: true }).pipe(
    Effect.catchTag("VercelSandboxFileNotFoundError", () => Effect.void),
    environmentFailure("clear an incomplete repository clone"),
  );
  const cloned = yield* wrapper
    .gitClone({
      url: `https://github.com/${access.repository.fullName}.git`,
      path: localPath,
      branch: access.repository.defaultBranch,
      depth: 1,
      username: "x-access-token",
      password: access.accessToken,
    })
    .pipe(environmentFailure("clone the repository"));
  if (cloned.exitCode !== 0) {
    return yield* new CodingEnvironmentUnavailableError({
      message: "The coding environment couldn't clone the repository.",
    });
  }
  const identity = yield* wrapper
    .executeCommand({
      cwd: localPath,
      command:
        "git config user.name 'Reintersect Agent' && git config user.email 'agent@reintersect.com'",
    })
    .pipe(environmentFailure("set the Git author for commits"));
  if (identity.exitCode !== 0) {
    return yield* new CodingEnvironmentUnavailableError({
      message: "The coding environment couldn't set the Git author for commits.",
    });
  }
  const setupResult = yield* setup
    .prepare({
      repositoryId,
      repositoryPath: localPath,
      sandbox: wrapper,
      workspaceId: currentUser.orgId,
      onProgress:
        onSetupProgress === undefined
          ? undefined
          : (steps) =>
              Clock.currentTimeMillis.pipe(
                Effect.flatMap((now) =>
                  onSetupProgress({
                    durationMilliseconds: now - setupStartedAt,
                    steps: steps.map(streamedSetupStep),
                    warnings: [],
                  }),
                ),
              ),
    })
    .pipe(
      Effect.catchIf(Schema.is(CodingWorkspaceSetupError), (error) =>
        Effect.zipRight(
          captureSetupFailed({
            conversationId,
            repositoryId,
            failingStage: setupStage(error.operation),
          }),
          Effect.fail(setupFailure(error)),
        ),
      ),
      environmentFailure("prepare the repository"),
    );
  const setupFinishedAt = yield* Clock.currentTimeMillis;
  const authentication = Buffer.from(`x-access-token:${access.accessToken}`).toString("base64");
  const remoteBranchList = yield* wrapper
    .executeCommand({
      cwd: localPath,
      command: "git ls-remote --heads origin 'refs/heads/reintersect/*'",
      environment: {
        GIT_CONFIG_COUNT: "1",
        GIT_CONFIG_KEY_0: "http.extraHeader",
        GIT_CONFIG_VALUE_0: `Authorization: Basic ${authentication}`,
      },
    })
    .pipe(environmentFailure("list the branches already in use"));
  if (remoteBranchList.exitCode !== 0) {
    return yield* new CodingEnvironmentUnavailableError({
      message: "The coding environment couldn't list the branches already in use.",
    });
  }
  const branchList = yield* wrapper.executeCommand({
    cwd: localPath,
    command: "git branch --all --format='%(refname:short)'",
  });
  if (branchList.exitCode !== 0) {
    return yield* new CodingEnvironmentUnavailableError({
      message: "The coding environment couldn't list the local branches.",
    });
  }
  const occupiedRemoteBranches = [
    ...branchList.stdout.split("\n").map((name) => name.trim().replace(/^origin\//, "")),
    ...remoteBranchList.stdout.split("\n").map(
      (line) =>
        line
          .trim()
          .split(/\s+/)[1]
          ?.replace(/^refs\/heads\//, "") ?? "",
    ),
  ].filter(Boolean);
  const created = yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.$queryRawUnsafe(
        "SELECT pg_advisory_xact_lock(hashtextextended($1, 0)) IS NULL AS acquired",
        repositoryId,
      );
      const claimedBranches = yield* db.memberAgentConversationCodingRepository.findMany({
        where: { githubRepositoryId: access.repository.repositoryId, branchName: { not: null } },
        select: { branchName: true },
      });
      const occupied = new Set([
        ...occupiedRemoteBranches,
        ...claimedBranches.map(({ branchName: claimedBranch }) => claimedBranch ?? ""),
      ]);
      const branch =
        [
          branchName,
          ...Array.from({ length: 99 }, (_, index) => `${branchName}-${index + 2}`),
        ].find((candidate) => !occupied.has(candidate)) ?? `${branchName}-101`;
      const prepared = yield* wrapper
        .executeCommand({
          cwd: localPath,
          command: `git remote set-url origin ${shellQuote(`https://github.com/${access.repository.fullName}.git`)} && git checkout -b ${shellQuote(branch)}`,
        })
        .pipe(environmentFailure("create the branch for this task"));
      if (prepared.exitCode !== 0) {
        return yield* new CodingEnvironmentUnavailableError({
          message: "The coding environment couldn't create the branch for this task.",
        });
      }
      const base = yield* wrapper.executeCommand({ cwd: localPath, command: "git rev-parse HEAD" });
      if (base.exitCode !== 0) {
        return yield* new CodingEnvironmentUnavailableError({
          message: "The coding environment couldn't read the commit this work starts from.",
        });
      }

      return yield* db.memberAgentConversationCodingRepository.create({
        data: {
          sandboxId: row.id,
          githubInstallationId: access.installationId,
          githubRepositoryId: repositoryId,
          owner: access.repository.owner,
          name: access.repository.name,
          localPath,
          defaultBranch: access.repository.defaultBranch,
          baseSha: base.stdout.trim(),
          branchName: branch,
        },
      });
    }),
  );
  const branch = created.branchName ?? branchName;

  yield* captureRepositoryOpened({
    conversationId,
    repositoryId,
    repositoryFullName: access.repository.fullName,
    branchName: branch,
    setupDurationMilliseconds: setupFinishedAt - setupStartedAt,
    setupWarningCount: setupResult.warnings.length,
  });

  return {
    repositoryId,
    fullName: access.repository.fullName,
    defaultBranch: created.defaultBranch,
    branch,
    workDir: visibleRuntimeText(localPath),
    setup: {
      durationMilliseconds: setupFinishedAt - setupStartedAt,
      steps: setupResult.steps.map(settledSetupStep),
      warnings: setupResult.warnings,
    },
  } satisfies OpenedRepository;
});
