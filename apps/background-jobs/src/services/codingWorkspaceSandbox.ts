import type { MemberAgentConversationCodingSandbox } from "@reintersect/database";
import { Buffer } from "node:buffer";
import { posix } from "node:path";
import { PrismaService } from "@reintersect/database";
import { PREVIEW_GATEWAY_PORT } from "@reintersect/effect/previewUrls";
import {
  CurrentUser,
  VercelSandbox,
  type VercelSandboxInstance,
} from "@reintersect/effect/services";
import { Array, Duration, Effect, Option, Order, pipe, Ref } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingEnvironmentUnavailableError } from "#ai/tools/coding/errors";
import {
  appendCodingSystemEvent,
  markCodingCommandTerminal,
  touchCodingSandboxTurn,
} from "#exports/services/codingRuntime";
import {
  COMMAND_INPUT_PATH,
  COMMAND_INPUT_SOURCE,
  COMMAND_RUNNER_HASH_PATH,
  COMMAND_RUNNER_PATH,
  COMMAND_RUNNER_SOURCE,
  COMMAND_RUNTIME_DIR,
} from "#services/codingCommandRunner";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import { CodingWorkspaceAttachments } from "#services/codingWorkspaceAttachments";
import {
  GIT_CREDENTIAL_HELPER_COMMAND,
  installSystemPackagesCommand,
} from "#services/codingWorkspaceProvisioning";
import { CodingWorkspaceSetup } from "#services/codingWorkspaceSetup";
import { GithubCoding } from "#services/githubCoding";
import { revokePersonalCommandEnvironments } from "#services/revokePersonalCommandEnvironments";
import { environmentFailure, hash, shellQuote } from "./codingWorkspaceHelpers";
import { synchronizeCodingRuntimeSession } from "./codingWorkspaceSession";
import {
  type CodingSandboxLease,
  CodingSandboxLeaseCache,
  SANDBOX_BASE_ENVIRONMENT,
  SANDBOX_DISPLAY_DIR,
  SANDBOX_WORKSPACE_DIR,
} from "./codingWorkspaceTypes";

const CODING_SANDBOX_SESSION_TIMEOUT = Duration.minutes(35);
const DISPLAY_LINK_COMMAND = `[ -L ${shellQuote(SANDBOX_DISPLAY_DIR)} ] || { mkdir -p -- ${shellQuote(posix.dirname(SANDBOX_DISPLAY_DIR))} && ln -s -- ${shellQuote(SANDBOX_WORKSPACE_DIR)} ${shellQuote(SANDBOX_DISPLAY_DIR)}; }`;

const credentialKey = (repositoryIds: ReadonlyArray<string>) =>
  pipe(repositoryIds, Array.dedupe, Array.sort(Order.string), Array.join(","));

const restoreRepositories = Effect.fn("codingWorkspace.restoreRepositories")(function* (
  sandboxId: string,
  wrapper: VercelSandboxInstance,
  setup: CodingWorkspaceSetup,
) {
  const db = yield* PrismaService;
  const github = yield* GithubCoding;
  const { orgId } = yield* CurrentUser;

  const repositories = yield* db.memberAgentConversationCodingRepository.findMany({
    where: { sandboxId },
  });

  yield* Effect.forEach(
    repositories,
    (repository) =>
      Effect.gen(function* () {
        const access = yield* github.accessRepository({
          orgId,
          repositoryId: repository.githubRepositoryId,
        });
        const repositoriesPath = `${SANDBOX_WORKSPACE_DIR}/repositories`;
        const localPath = `${repositoriesPath}/${repository.owner}-${repository.name}`;
        const branch = repository.branchName;
        const cleared = yield* wrapper.executeCommand({
          command: `mkdir -p -- ${shellQuote(repositoriesPath)} && rm -rf -- ${shellQuote(localPath)}`,
        });
        if (cleared.exitCode !== 0) {
          return yield* new CodingEnvironmentUnavailableError({
            message: "The coding environment couldn't clear a repository before restoring it.",
          });
        }
        const cloned = yield* wrapper
          .gitClone({
            url: `https://github.com/${repository.owner}/${repository.name}.git`,
            path: localPath,
            branch: repository.defaultBranch,
            depth: 1,
            username: "x-access-token",
            password: access.accessToken,
          })
          .pipe(environmentFailure("restore a repository"));
        if (cloned.exitCode !== 0) {
          return yield* new CodingEnvironmentUnavailableError({
            message: "The coding environment couldn't clone a repository again.",
          });
        }
        yield* setup
          .prepare({
            repositoryId: repository.githubRepositoryId,
            repositoryPath: localPath,
            sandbox: wrapper,
            workspaceId: orgId,
          })
          .pipe(environmentFailure("set up a restored repository"));
        if (branch !== null) {
          const authentication = Buffer.from(`x-access-token:${access.accessToken}`).toString(
            "base64",
          );
          const fetched = yield* branch === repository.defaultBranch
            ? Effect.succeed({ exitCode: 1 })
            : wrapper
                .executeCommand({
                  cwd: localPath,
                  command: `git fetch --depth=1 origin ${shellQuote(branch)} && git checkout -B ${shellQuote(branch)} FETCH_HEAD`,
                  environment: {
                    GIT_CONFIG_COUNT: "1",
                    GIT_CONFIG_KEY_0: "http.extraHeader",
                    GIT_CONFIG_VALUE_0: `Authorization: Basic ${authentication}`,
                  },
                })
                .pipe(environmentFailure("restore the branch for this task"));
          const restored = yield* fetched.exitCode === 0
            ? Effect.succeed(fetched)
            : wrapper
                .executeCommand({
                  cwd: localPath,
                  command: `git checkout -B ${shellQuote(branch)}`,
                })
                .pipe(environmentFailure("restore the branch for this task"));
          if (restored.exitCode !== 0) {
            return yield* new CodingEnvironmentUnavailableError({
              message: "The coding environment couldn't restore the branch for this task.",
            });
          }
        }
        const sanitizedRemote = yield* wrapper.executeCommand({
          cwd: localPath,
          command: `git remote set-url origin ${shellQuote(`https://github.com/${repository.owner}/${repository.name}.git`)}`,
        });
        if (sanitizedRemote.exitCode !== 0) {
          return yield* new CodingEnvironmentUnavailableError({
            message: "The coding environment couldn't reset the repository's GitHub remote.",
          });
        }
        yield* db.memberAgentConversationCodingRepository.update({
          where: { id: repository.id },
          data: { localPath },
        });
      }),
    { concurrency: 2, discard: true },
  );
});

const finishStoppingSandbox = Effect.fn("codingWorkspace.finishStoppingSandbox")(function* (
  row: Pick<MemberAgentConversationCodingSandbox, "id" | "lifecycleRevision" | "vercelSandboxName">,
) {
  const db = yield* PrismaService;
  const vercel = yield* VercelSandbox;

  const previous = yield* vercel.getSandboxWithoutResume(row.vercelSandboxName);
  yield* previous.stop;
  yield* db.memberAgentConversationCodingSandbox.updateMany({
    where: { id: row.id, lifecycleRevision: row.lifecycleRevision, state: "Stopping" },
    data: { state: "Stopped", previewIdleUntil: null, previewGatewayOrigin: null },
  });
});

export const sandbox = Effect.fn("codingWorkspace.sandbox")(function* (
  options: { readonly touchTurn?: boolean } = {},
) {
  const db = yield* PrismaService;
  const vercel = yield* VercelSandbox;
  const environmentVariables = yield* CodingEnvironmentVariables;
  const setup = yield* CodingWorkspaceSetup;
  const github = yield* GithubCoding;
  const attachments = yield* Effect.serviceOption(CodingWorkspaceAttachments);
  const { conversationId } = yield* CodingConversationContext;
  const leaseCache = yield* Effect.serviceOption(CodingSandboxLeaseCache);

  const cachedLease = yield* Option.match(leaseCache, {
    onNone: () => Effect.succeed(Option.none<CodingSandboxLease>()),
    onSome: (leases) =>
      Ref.get(leases).pipe(
        Effect.map((current) => Option.fromNullable(current.get(conversationId))),
      ),
  });
  if (Option.isSome(cachedLease)) return cachedLease.value;

  const row = yield* options.touchTurn === false
    ? db.memberAgentConversationCodingSandbox.findUnique({ where: { conversationId } }).pipe(
        Effect.map(Option.fromNullable),
        Effect.flatMap(
          Option.match({
            onNone: () =>
              Effect.fail(
                new CodingEnvironmentUnavailableError({
                  message: "This conversation has no coding environment to reopen.",
                }),
              ),
            onSome: Effect.succeed,
          }),
        ),
      )
    : touchCodingSandboxTurn({ conversationId });
  if (options.touchTurn === false && row.state !== "Running") {
    return yield* new CodingEnvironmentUnavailableError({
      message: "The coding environment isn't running.",
      suggestedRecovery: "Open a repository to start it, then try again.",
    });
  }
  yield* finishStoppingSandbox(row).pipe(Effect.when(() => row.state === "Stopping"));

  const wrapper = yield* vercel
    .createSandbox({
      name: row.vercelSandboxName,
      environment: SANDBOX_BASE_ENVIRONMENT,
      networkPolicy: "allow-all",
      ports: [PREVIEW_GATEWAY_PORT],
    })
    .pipe(environmentFailure("reopen"));
  yield* wrapper.start.pipe(environmentFailure("start up"));
  if (options.touchTurn === false) {
    const stillRunning = yield* db.memberAgentConversationCodingSandbox.findFirst({
      where: { id: row.id, state: "Running" },
      select: { id: true },
    });
    if (stillRunning === null) {
      yield* wrapper.stop.pipe(Effect.ignore);

      return yield* new CodingEnvironmentUnavailableError({
        message: "The coding environment stopped before the background work finished.",
        suggestedRecovery: "Open the repository again and rerun the command.",
      });
    }
  }
  const { orgId } = yield* CurrentUser;
  yield* Option.match(attachments, {
    onNone: () => Effect.void,
    onSome: (service) =>
      service
        .mount({ conversationId, organizationId: orgId, sandbox: wrapper })
        .pipe(environmentFailure("open the attached files")),
  });

  yield* wrapper
    .extendTimeout(Duration.toMillis(CODING_SANDBOX_SESSION_TIMEOUT))
    .pipe(environmentFailure("extend its session"));

  const runnerBundleHash = hash(`${COMMAND_RUNNER_SOURCE}${COMMAND_INPUT_SOURCE}`).slice(0, 32);
  const probe = yield* wrapper
    .executeCommand({
      command: `test -f ${shellQuote(COMMAND_RUNNER_PATH)}; echo "runner=$?"; mkdir -p -- ${shellQuote(`${SANDBOX_WORKSPACE_DIR}/repositories`)} ${shellQuote(COMMAND_RUNTIME_DIR)} && { test "$(cat ${shellQuote(COMMAND_RUNNER_HASH_PATH)} 2>/dev/null)" = ${shellQuote(runnerBundleHash)}; echo "current=$?"; command -v rg >/dev/null 2>&1; echo "rg=$?"; command -v gh >/dev/null 2>&1; echo "gh=$?"; ${GIT_CREDENTIAL_HELPER_COMMAND} >/dev/null 2>&1; echo "helper=$?"; ${DISPLAY_LINK_COMMAND} >/dev/null 2>&1; echo "link=$?"; }`,
    })
    .pipe(environmentFailure("check its own state"));
  if (probe.exitCode !== 0) {
    return yield* new CodingEnvironmentUnavailableError({
      message: "The coding environment couldn't report its own state.",
    });
  }
  const runnerPresent = /(?:^|\n)runner=0(?:\n|$)/.test(probe.stdout);
  const runnerCurrent = /(?:^|\n)current=0(?:\n|$)/.test(probe.stdout);
  const searchToolPresent = /(?:^|\n)rg=0(?:\n|$)/.test(probe.stdout);
  const githubCliPresent = /(?:^|\n)gh=0(?:\n|$)/.test(probe.stdout);
  const credentialHelperConfigured = /(?:^|\n)helper=0(?:\n|$)/.test(probe.stdout);
  const displayPathLinked = /(?:^|\n)link=0(?:\n|$)/.test(probe.stdout);
  const rebuilt = row.leaseCommittedAt !== null && !runnerPresent;
  yield* Effect.all(
    [
      wrapper.writeFile({ path: COMMAND_RUNNER_PATH, content: COMMAND_RUNNER_SOURCE }),
      wrapper.writeFile({ path: COMMAND_INPUT_PATH, content: COMMAND_INPUT_SOURCE }),
    ],
    { concurrency: 2 },
  ).pipe(
    Effect.zipRight(
      wrapper.writeFile({ path: COMMAND_RUNNER_HASH_PATH, content: runnerBundleHash }),
    ),
    Effect.unless(() => runnerCurrent),
  );
  const missingPackages = Array.filterMap(
    [
      { name: "ripgrep", present: searchToolPresent },
      { name: "gh", present: githubCliPresent },
    ],
    ({ name, present }) => (present ? Option.none() : Option.some(name)),
  );
  yield* Effect.forEach(
    missingPackages,
    (name) =>
      wrapper
        .executeCommand({ command: installSystemPackagesCommand([name]), timeoutMs: 120_000 })
        .pipe(Effect.ignore),
    { discard: true },
  );
  yield* Effect.logWarning("The sandbox git credential helper could not be configured").pipe(
    Effect.unless(() => credentialHelperConfigured),
  );
  yield* Effect.logWarning("The sandbox display path could not be linked to the workspace").pipe(
    Effect.unless(() => displayPathLinked),
  );

  const scheduling = yield* Effect.serviceOption(CodingRuntimeScheduling);
  const personalEnvironmentAvailable =
    yield* environmentVariables.personalAvailable(conversationId);
  yield* revokePersonalCommandEnvironments(conversationId).pipe(
    Effect.unless(() => personalEnvironmentAvailable),
    environmentFailure("separate the shared command environment"),
  );

  if (row.leaseCommittedAt === null || rebuilt) {
    yield* db.memberAgentConversationCodingSandbox.update({
      where: { id: row.id },
      data: {
        vercelSandboxName: wrapper.id,
        state: "Running",
        leaseCommittedAt: new Date(),
      },
    });
    yield* wrapper.commitLease;

    if (rebuilt) {
      const interruptedCommands = yield* db.memberAgentConversationCodingCommand.findMany({
        where: { sandboxId: row.id, state: { in: ["Queued", "Running"] } },
        select: { id: true },
      });
      yield* Effect.forEach(
        interruptedCommands,
        ({ id }) =>
          markCodingCommandTerminal({ commandId: id, state: "Lost" }).pipe(
            Effect.flatMap((transitioned) =>
              Option.match(scheduling, {
                onNone: () => Effect.void,
                onSome: (service) =>
                  service.scheduleContinuation(id).pipe(Effect.when(() => transitioned)),
              }),
            ),
          ),
        { discard: true },
      );
      yield* restoreRepositories(row.id, wrapper, setup);
      yield* appendCodingSystemEvent({
        conversationId,
        kind: "coding-sandbox-rebuilt",
        summary:
          "The coding environment was rebuilt after its previous sandbox became unavailable. Repository working copies were restored; inspect local state before continuing.",
      });
    }
  } else if (options.touchTurn !== false && row.state !== "Running") {
    yield* db.memberAgentConversationCodingSandbox.update({
      where: { id: row.id },
      data: { state: "Running" },
    });
  }

  yield* Option.match(scheduling, {
    onNone: () => Effect.void,
    onSome: (service) =>
      service.resumeCommandWatches(conversationId).pipe(Effect.unless(() => rebuilt)),
  });

  yield* synchronizeCodingRuntimeSession(row, wrapper);

  const currentRow = yield* db.memberAgentConversationCodingSandbox
    .findUniqueOrThrow({ where: { id: row.id } })
    .pipe(environmentFailure("confirm it is ready"));
  const mintCredential = yield* Effect.cachedFunction((key: string) =>
    github
      .sandboxCredential({ orgId, repositoryIds: key === "" ? [] : key.split(",") })
      .pipe(Effect.uninterruptible),
  );
  const githubCredential = (repositoryIds: ReadonlyArray<string>) =>
    mintCredential(credentialKey(repositoryIds));
  const lease: CodingSandboxLease = { row: currentRow, wrapper, githubCredential };
  yield* Option.match(leaseCache, {
    onNone: () => Effect.void,
    onSome: (leases) =>
      Ref.update(leases, (current) => new Map(current).set(conversationId, lease)),
  }).pipe(Effect.when(() => options.touchTurn !== false));

  return lease;
});
