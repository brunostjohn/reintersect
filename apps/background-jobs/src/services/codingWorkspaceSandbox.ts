import type { MemberAgentConversationCodingSandbox } from "@reintersect/database";
import { Buffer } from "node:buffer";
import { PrismaService } from "@reintersect/database";
import { SANDBOX_EXPOSED_PORTS } from "@reintersect/effect/previewUrls";
import {
  CurrentUser,
  VercelSandbox,
  type VercelSandboxInstance,
} from "@reintersect/effect/services";
import { Array, Clock, Duration, Effect, Option, Order, pipe, Ref } from "effect";
import { markHarnessTasksLost } from "#ai/harness/activity/index";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingEnvironmentUnavailableError } from "#ai/tools/coding/errors";
import {
  CLEARED_SANDBOX_LEASES,
  type CodingSandboxRetention,
  markCodingCommandTerminal,
  touchCodingSandboxTurn,
} from "#exports/services/codingRuntime";
import { appendConversationSystemEvent } from "#exports/services/conversationSystemEvents";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import {
  BOOT_SCRIPT_PATH,
  CODING_SANDBOX_IMAGE,
  decodeImageManifest,
  IMAGE_MANIFEST_PATH,
} from "#services/codingSandboxImage";
import { CodingWorkspaceAttachments } from "#services/codingWorkspaceAttachments";
import { CodingWorkspaceMaterialize } from "#services/codingWorkspaceMaterialize";
import { CodingWorkspaceSetup } from "#services/codingWorkspaceSetup";
import { GithubCoding } from "#services/githubCoding";
import { revokePersonalCommandEnvironments } from "#services/revokePersonalCommandEnvironments";
import { environmentFailure, shellQuote } from "./codingWorkspaceHelpers";
import { configureGitIdentity, REPOSITORIES_PATH } from "./codingWorkspaceRepositoryClone";
import { synchronizeCodingRuntimeSession } from "./codingWorkspaceSession";
import { type CodingSandboxLease, CodingSandboxLeaseCache } from "./codingWorkspaceTypes";

const CODING_SANDBOX_SESSION_TIMEOUT = Duration.minutes(35);
const SANDBOX_IMAGE_CHANGED_MESSAGE =
  "The sandbox image changed; the next turn rebuilds the environment.";
const REPOSITORY_SETUP_REBUILD_SUMMARY = "The sandbox was rebuilt; setup re-ran during restore.";
const SANDBOX_REBUILT_SUMMARY =
  "The coding environment was rebuilt on the current sandbox image. Repository working copies were restored; uncommitted edits from the previous sandbox are gone, so inspect local state before continuing.";
const SANDBOX_STATE_COMMAND = `${shellQuote(BOOT_SCRIPT_PATH)}; base64 -w0 ${shellQuote(IMAGE_MANIFEST_PATH)}`;
const BOOT_STATUS_LINE = /^reintersect-boot .*$/m;
const BOOT_DAEMON_STOPPED = /\b(?:dbus|avahi|docker)=0\b/;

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
        const localPath = `${REPOSITORIES_PATH}/${repository.owner}-${repository.name}`;
        const branch = repository.branchName;
        const cleared = yield* wrapper.executeCommand({
          command: `rm -rf -- ${shellQuote(localPath)}`,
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

const bootSandboxImage = Effect.fn("codingWorkspace.bootSandboxImage")(function* (
  wrapper: VercelSandboxInstance,
) {
  const probe = yield* wrapper
    .executeCommand({ command: SANDBOX_STATE_COMMAND })
    .pipe(environmentFailure("check its own state"));
  const bootStatus = BOOT_STATUS_LINE.exec(probe.stdout)?.[0] ?? "";

  yield* Effect.logInfo("The coding sandbox reported its boot state").pipe(
    Effect.annotateLogs({ boot: bootStatus }),
  );
  yield* Effect.logWarning("A coding sandbox daemon is not running").pipe(
    Effect.annotateLogs({ boot: bootStatus }),
    Effect.when(() => BOOT_DAEMON_STOPPED.test(bootStatus)),
  );

  return yield* decodeImageManifest(probe.stdout.trim().split("\n").at(-1) ?? "").pipe(
    Option.match({
      onNone: () =>
        Effect.fail(
          new CodingEnvironmentUnavailableError({
            message: "The coding environment is not running the expected sandbox image.",
          }),
        ),
      onSome: Effect.succeed,
    }),
  );
});

interface ReplaceStaleSandboxOptions {
  readonly backgroundTurn: boolean;
  readonly imageStale: boolean;
  readonly row: Pick<
    MemberAgentConversationCodingSandbox,
    "leaseCommittedAt" | "vercelSandboxName"
  >;
}

const replaceStaleSandbox = Effect.fn("codingWorkspace.replaceStaleSandbox")(function* ({
  backgroundTurn,
  imageStale,
  row,
}: ReplaceStaleSandboxOptions) {
  const vercel = yield* VercelSandbox;

  if (!imageStale || row.leaseCommittedAt === null) return;
  if (backgroundTurn) {
    return yield* new CodingEnvironmentUnavailableError({
      message: SANDBOX_IMAGE_CHANGED_MESSAGE,
      suggestedRecovery: "Open the repository again so the next turn rebuilds the environment.",
    });
  }

  yield* vercel.getSandboxWithoutResume(row.vercelSandboxName).pipe(
    Effect.flatMap((previous) => previous.stop),
    Effect.scoped,
    Effect.ignore,
  );
  yield* vercel.deleteSandbox(row.vercelSandboxName).pipe(
    Effect.catchTag("VercelSandboxNotFoundError", () => Effect.void),
    environmentFailure("replace its previous sandbox"),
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
    data: { state: "Stopped", ...CLEARED_SANDBOX_LEASES },
  });
});

interface SandboxOptions {
  readonly touchTurn?: boolean;
  readonly retention?: CodingSandboxRetention;
}

export const sandbox = Effect.fn("codingWorkspace.sandbox")(function* (
  options: SandboxOptions = {},
) {
  const db = yield* PrismaService;
  const vercel = yield* VercelSandbox;
  const environmentVariables = yield* CodingEnvironmentVariables;
  const setup = yield* CodingWorkspaceSetup;
  const github = yield* GithubCoding;
  const attachments = yield* Effect.serviceOption(CodingWorkspaceAttachments);
  const materialize = yield* Effect.serviceOption(CodingWorkspaceMaterialize);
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
    : touchCodingSandboxTurn({ conversationId, retention: options.retention });
  if (options.touchTurn === false && row.state !== "Running") {
    return yield* new CodingEnvironmentUnavailableError({
      message: "The coding environment isn't running.",
      suggestedRecovery: "Open a repository to start it, then try again.",
    });
  }
  yield* finishStoppingSandbox(row).pipe(Effect.when(() => row.state === "Stopping"));

  const image = yield* CODING_SANDBOX_IMAGE.pipe(
    environmentFailure("read its sandbox image configuration"),
  );
  const imageStale = row.imageRef !== image;
  yield* replaceStaleSandbox({ backgroundTurn: options.touchTurn === false, imageStale, row });

  const wrapper = yield* vercel
    .createSandbox({
      image,
      name: row.vercelSandboxName,
      networkPolicy: "allow-all",
      ports: SANDBOX_EXPOSED_PORTS,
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
  yield* Option.match(materialize, {
    onNone: () => Effect.void,
    onSome: (service) =>
      service
        .ensure({ conversationId, organizationId: orgId, sandbox: wrapper })
        .pipe(Effect.unless(() => options.touchTurn === false)),
  });

  yield* wrapper
    .extendTimeout(Duration.toMillis(CODING_SANDBOX_SESSION_TIMEOUT))
    .pipe(environmentFailure("extend its session"));

  const imageManifest = yield* bootSandboxImage(wrapper);
  const rebuilt = row.leaseCommittedAt !== null && (imageStale || wrapper.created);

  yield* configureGitIdentity(wrapper, orgId).pipe(
    environmentFailure("set the Git author for commits"),
    Effect.ignore,
    Effect.when(() => wrapper.created),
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
        wakeFailedAt: null,
        leaseCommittedAt: new Date(),
        imageRef: image,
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
        ({ id }) => markCodingCommandTerminal({ commandId: id, state: "Lost" }),
        { discard: true },
      );
      yield* Option.match(scheduling, {
        onNone: () => Effect.void,
        onSome: (service) => service.scheduleContinuations(conversationId),
      });
      yield* db.memberAgentConversationTask.updateMany({
        where: { conversationId, kind: "RepositorySetup", state: "Running" },
        data: {
          state: "Lost",
          finishedAt: new Date(yield* Clock.currentTimeMillis),
          summary: REPOSITORY_SETUP_REBUILD_SUMMARY,
        },
      });
      yield* markHarnessTasksLost(conversationId);
      yield* restoreRepositories(row.id, wrapper, setup);
      yield* appendConversationSystemEvent({
        conversationId,
        kind: "coding-sandbox-rebuilt",
        data: { summary: SANDBOX_REBUILT_SUMMARY },
      });
    }
  } else if (options.touchTurn !== false && row.state !== "Running") {
    yield* db.memberAgentConversationCodingSandbox.update({
      where: { id: row.id },
      data: { state: "Running", wakeFailedAt: null },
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
  const lease: CodingSandboxLease = {
    row: currentRow,
    wrapper,
    image: imageManifest,
    githubCredential,
  };
  yield* Option.match(leaseCache, {
    onNone: () => Effect.void,
    onSome: (leases) =>
      Ref.update(leases, (current) => new Map(current).set(conversationId, lease)),
  }).pipe(Effect.when(() => options.touchTurn !== false));

  return lease;
});
