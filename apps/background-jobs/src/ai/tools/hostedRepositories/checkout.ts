import type {
  CloneHostedRepositoryOutput,
  HostedCheckoutSetup,
  PullHostedRepositoryOutput,
  PushHostedRepositoryOutput,
} from "@reintersect/database/agentTranscript";
import type { HostedRepositoryRecord, VercelSandboxInstance } from "@reintersect/effect/services";
import type {
  CloneHostedRepositoryRequest,
  PullHostedRepositoryRequest,
  PushHostedRepositoryRequest,
} from "./types";
import { HostedRepositories } from "@reintersect/effect/services";
import { Effect, Either, Option } from "effect";
import {
  cloneHostedRepository as cloneCheckout,
  commitHostedCheckout,
  hostedCommitAuthor,
  prepareHostedCheckout,
  pullHostedRepository as pullCheckout,
  pushHostedRepository as pushCheckout,
} from "#hostedRepositories/index";
import { CodingWorkspace } from "#services/codingWorkspace";
import { loadUsableRepository, usableRepository } from "./access";
import { captureRepositoryCloned, captureRepositoryPushed } from "./analytics";
import { HOSTED_COMMIT_MESSAGE, HOSTED_SETUP_RECOVERY, HOSTED_SETUP_SKIPPED } from "./constants";
import { defaultCheckoutFolder, sandboxFolder } from "./paths";
import { hostedRefusal } from "./refusals";
import { hostedRepositorySummary } from "./summary";

const invalidFolder = (path: string) =>
  hostedRefusal({
    reason: "invalid-path",
    message: `${path} isn't a folder inside /reintersect/sandbox`,
  });

const refreshed = Effect.fn("ai.hostedRepositories.refreshed")(function* (
  repository: HostedRepositoryRecord,
) {
  const repositories = yield* HostedRepositories;

  const current = yield* repositories.find(repository.id);

  return Option.getOrElse(current, () => repository);
});

interface SetupFailure {
  readonly message: string;
  readonly output: string | undefined;
}

const setupFailed = ({ message, output }: SetupFailure): HostedCheckoutSetup => ({
  state: "failed",
  message,
  ...(output === undefined ? {} : { output }),
  recovery: HOSTED_SETUP_RECOVERY,
});

interface CheckoutSetupOptions {
  readonly sandbox: VercelSandboxInstance;
  readonly repository: HostedRepositoryRecord;
  readonly path: string;
}

const checkoutSetup = Effect.fn("ai.hostedRepositories.checkoutSetup")(function* ({
  sandbox,
  repository,
  path,
}: CheckoutSetupOptions) {
  const workspace = yield* CodingWorkspace;

  return yield* workspace
    .runCheckoutSetup({ sandbox, repositoryId: repository.id, name: repository.name, path })
    .pipe(
      Effect.map(
        Option.match({
          onNone: (): HostedCheckoutSetup => ({ state: "skipped", message: HOSTED_SETUP_SKIPPED }),
          onSome: (setup): HostedCheckoutSetup => ({ ...setup, state: "completed" }),
        }),
      ),
      Effect.catchTags({
        CodingActionableError: ({ message, context }) =>
          Effect.succeed(setupFailed({ message, output: context })),
        CodingEnvironmentUnavailableError: ({ message }) =>
          Effect.succeed(setupFailed({ message, output: undefined })),
      }),
    );
});

export const cloneHostedRepository = Effect.fn("ai.hostedRepositories.clone")(function* ({
  repositoryId,
  path,
}: CloneHostedRepositoryRequest) {
  const workspace = yield* CodingWorkspace;

  const loaded = yield* loadUsableRepository({ repositoryId, write: false });

  if (Either.isLeft(loaded)) return loaded.left;

  const repository = loaded.right;
  const folder = Option.match(Option.fromNullable(path), {
    onNone: () => Option.some(defaultCheckoutFolder(repository)),
    onSome: sandboxFolder,
  });

  if (Option.isNone(folder)) return invalidFolder(path ?? "");

  const { wrapper: sandbox } = yield* workspace.sandbox();
  const cloned = yield* cloneCheckout({ sandbox, repository, path: folder.value });

  yield* captureRepositoryCloned({ repository, empty: cloned.status === "initialized-empty" }).pipe(
    Effect.unless(() => cloned.status === "already-cloned"),
  );

  const setup = yield* checkoutSetup({ sandbox, repository, path: cloned.path }).pipe(
    Effect.when(() => cloned.status === "cloned"),
  );

  return {
    status: cloned.status,
    repository: hostedRepositorySummary(repository),
    path: cloned.path,
    branch: cloned.branch,
    headSha: Option.getOrNull(cloned.headSha),
    ...Option.match(setup, { onNone: () => ({}), onSome: (outcome) => ({ setup: outcome }) }),
  } satisfies CloneHostedRepositoryOutput;
});

export const pullHostedRepository = Effect.fn("ai.hostedRepositories.pull")(function* ({
  repositoryId,
  path,
}: PullHostedRepositoryRequest) {
  const workspace = yield* CodingWorkspace;

  const loaded = yield* loadUsableRepository({ repositoryId, write: false });

  if (Either.isLeft(loaded)) return loaded.left;

  const repository = loaded.right;
  const folder = sandboxFolder(path);

  if (Option.isNone(folder)) return invalidFolder(path);

  const { wrapper: sandbox } = yield* workspace.sandbox();

  yield* prepareHostedCheckout({ sandbox, repository, path: folder.value });

  const pulled = yield* pullCheckout({ sandbox, repository, path: folder.value });
  const branch = repository.defaultBranch;

  return {
    status: pulled.status,
    repository: hostedRepositorySummary(repository),
    path: folder.value,
    headSha: Option.getOrNull(pulled.headSha),
    remoteSha: Option.getOrNull(pulled.remoteSha),
    ...(pulled.status === "diverged" && {
      recovery: `The clone and the remote have diverged. In ${folder.value}, run git rebase origin/${branch}, resolve any conflicts, then call PushHostedRepository.`,
    }),
  } satisfies PullHostedRepositoryOutput;
});

export const pushHostedRepository = Effect.fn("ai.hostedRepositories.push")(function* ({
  repositoryId,
  path,
  message,
}: PushHostedRepositoryRequest) {
  const workspace = yield* CodingWorkspace;

  const loaded = yield* loadUsableRepository({ repositoryId, write: true });

  if (Either.isLeft(loaded)) return loaded.left;

  const repository = loaded.right;
  const folder = sandboxFolder(path);

  if (Option.isNone(folder)) return invalidFolder(path);

  const { wrapper: sandbox } = yield* workspace.sandbox();

  yield* prepareHostedCheckout({ sandbox, repository, path: folder.value });

  const author = yield* hostedCommitAuthor;
  const committed = yield* commitHostedCheckout({
    sandbox,
    repositoryId: repository.id,
    path: folder.value,
    message: message ?? HOSTED_COMMIT_MESSAGE,
    author,
  });
  const pushed = yield* pushCheckout({ sandbox, repository, path: folder.value });
  const current = yield* refreshed(repository);
  const landedDuringMove = pushed.status === "pushed" && !pushed.bootstrap && !pushed.recorded;
  const moved = Either.getLeft(usableRepository(current, true));

  if (landedDuringMove && Option.isSome(moved)) return moved.value;

  yield* captureRepositoryPushed({ repository, bootstrap: pushed.bootstrap, committed }).pipe(
    Effect.when(() => pushed.status === "pushed"),
  );

  return {
    status: pushed.status,
    repository: hostedRepositorySummary(current),
    path: folder.value,
    branch: repository.defaultBranch,
    headSha: pushed.headSha,
    committed,
    firstPush: pushed.bootstrap,
  } satisfies PushHostedRepositoryOutput;
});
