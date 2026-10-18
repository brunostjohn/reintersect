import type { CreateHostedRepositoryOutput } from "@reintersect/database/agentTranscript";
import type { HostedRepositoryRecord, VercelSandboxInstance } from "@reintersect/effect/services";
import type { CreateHostedRepositoryRequest, SandboxFolderOptions } from "./types";
import { posix } from "node:path";
import {
  CurrentUser,
  githubRepositoryFix,
  HOSTED_REPOSITORY_DEFAULT_BRANCH,
  HostedRepositories,
} from "@reintersect/effect/services";
import { Effect, Either, Option } from "effect";
import {
  alreadyLinkedRefusal,
  linkAppSourceRepository,
  loadLinkableApp,
} from "#ai/tools/appBuilder/sourceRepository";
import {
  commitHostedCheckout,
  hostedCommitAuthor,
  localHeadOf,
  markHostedCheckout,
  pushHostedRepository,
  startHostedCheckout,
} from "#hostedRepositories/index";
import { CodingWorkspace } from "#services/codingWorkspace";
import { captureRepositoryCreated, captureRepositoryPushed } from "./analytics";
import {
  HOSTED_COMMIT_MESSAGE,
  HOSTED_INITIAL_COMMIT_MESSAGE,
  HOSTED_LATER_PUSHES,
  HOSTED_NEW_REPOSITORY,
  HOSTED_STORED_BY_REINTERSECT,
} from "./constants";
import { HostedRepositoryTurn } from "./context";
import { sandboxFolder } from "./paths";
import { hostedRefusal, hostedRefusalOf } from "./refusals";
import { hostedRepositorySummary } from "./summary";
import { ensureWorkspaceConfiguration } from "./workspaceConfiguration";

const GITHUB_FIX_NEXT =
  "githubFix says why GitHub wasn't used: tell the member why in one plain sentence, and give them githubFix.url when it is set.";

interface PrepareFolderOptions extends SandboxFolderOptions {
  readonly message: Option.Option<string>;
}

const prepareFolder = Effect.fn("ai.hostedRepositories.prepareFolder")(function* ({
  sandbox,
  path,
  message,
}: PrepareFolderOptions) {
  const folder = { sandbox, repositoryId: HOSTED_NEW_REPOSITORY, path };

  yield* startHostedCheckout({ ...folder, branch: HOSTED_REPOSITORY_DEFAULT_BRANCH });

  const configuration = yield* ensureWorkspaceConfiguration({ sandbox, path });

  const before = yield* localHeadOf(folder);
  const author = yield* hostedCommitAuthor;
  const committed = yield* commitHostedCheckout({
    ...folder,
    author,
    message: Option.getOrElse(message, () =>
      Option.isSome(before) ? HOSTED_COMMIT_MESSAGE : HOSTED_INITIAL_COMMIT_MESSAGE,
    ),
  });
  const head = yield* Effect.if(committed, {
    onTrue: () => localHeadOf(folder),
    onFalse: () => Effect.succeed(before),
  });

  return { committed, head, configuration };
});

interface BootstrapOptions {
  readonly sandbox: VercelSandboxInstance;
  readonly repository: HostedRepositoryRecord;
  readonly path: string;
  readonly committed: boolean;
}

const bootstrap = Effect.fn("ai.hostedRepositories.bootstrap")(
  ({ sandbox, repository, path, committed }: BootstrapOptions) =>
    markHostedCheckout({ sandbox, repository, path }).pipe(
      Effect.zipRight(pushHostedRepository({ sandbox, repository, path })),
      Effect.tap((pushed) =>
        captureRepositoryPushed({ repository, bootstrap: pushed.bootstrap, committed }),
      ),
      Effect.mapError((error) =>
        Option.getOrElse(hostedRefusalOf(error), () =>
          hostedRefusal({ reason: "git-failed", message: "The first push failed" }),
        ),
      ),
      Effect.tapError(({ reason }) =>
        Effect.logWarning("The first push to a new hosted repository failed", {
          repositoryId: repository.id,
          reason,
        }),
      ),
      Effect.either,
    ),
);

export const createHostedRepository = Effect.fn("ai.hostedRepositories.create")(function* (
  request: CreateHostedRepositoryRequest,
) {
  const workspace = yield* CodingWorkspace;
  const repositories = yield* HostedRepositories;
  const user = yield* CurrentUser;
  const { agentKind } = yield* HostedRepositoryTurn;

  const folder = sandboxFolder(request.path);

  if (Option.isNone(folder)) {
    return hostedRefusal({
      reason: "invalid-path",
      message: `${request.path} isn't a folder inside /reintersect/sandbox`,
    });
  }

  const loadedApp = yield* Effect.transposeMapOption(Option.fromNullable(request.appId), (appId) =>
    loadLinkableApp({ user, appId }),
  );
  const appRefusal = Option.flatMap(loadedApp, (loaded) =>
    Either.match(loaded, {
      onLeft: Option.some,
      onRight: ({ sourceRepositoryId }) => Option.map(sourceRepositoryId, alreadyLinkedRefusal),
    }),
  );

  if (Option.isSome(appRefusal)) return appRefusal.value;

  const app = Option.flatMap(loadedApp, Either.getRight);

  const { wrapper: sandbox } = yield* workspace.sandbox();
  const prepared = yield* prepareFolder({
    sandbox,
    path: folder.value,
    message: Option.fromNullable(request.message),
  });

  if (Option.isNone(prepared.head)) {
    return hostedRefusal({ reason: "no-commits", message: `${folder.value} has no files to keep` });
  }

  const storedByReintersect = request.provider === "code_storage";
  const creation = yield* repositories
    .create({
      workspaceId: user.orgId,
      creatorMemberId: user.memberId,
      kind: request.kind,
      name:
        request.name ??
        Option.match(app, {
          onNone: () => posix.basename(folder.value),
          onSome: ({ slug }) => slug,
        }),
      preferGithub: !storedByReintersect,
    })
    .pipe(
      Effect.map(Either.right),
      Effect.catchTag("HostedRepositoryProviderUnavailableError", (error) =>
        storedByReintersect
          ? Effect.succeed(
              Either.left(
                hostedRefusal({
                  reason: "storage-unavailable",
                  message: "Reintersect can't keep repositories for this workspace",
                }),
              ),
            )
          : Effect.fail(error),
      ),
    );

  if (Either.isLeft(creation)) return creation.left;

  const created = creation.right;
  const linked = yield* Effect.transposeMapOption(app, (target) =>
    linkAppSourceRepository({
      user,
      agentKind,
      app: target,
      repository: created.repository,
      via: "create",
    }),
  );
  const linkedAppId = Option.flatMap(linked, (output) =>
    output.status === "refused" ? Option.none<string>() : Option.some(output.appId),
  );

  yield* captureRepositoryCreated({
    repository: created.repository,
    linkedApp: Option.isSome(linkedAppId),
    requestedProvider: Option.fromNullable(request.provider),
    githubUnavailableReason: created.githubUnavailableReason,
  });

  const pushed = yield* bootstrap({
    sandbox,
    repository: created.repository,
    path: folder.value,
    committed: prepared.committed,
  });
  const current = yield* repositories
    .find(created.repository.id)
    .pipe(Effect.map(Option.getOrElse(() => created.repository)));
  const stored = current.location._tag !== "GitHub";
  const githubFix = yield* Effect.transposeMapOption(
    Option.filter(created.githubUnavailableReason, () => stored),
    githubRepositoryFix,
  );
  const storedNote = stored ? ` ${HOSTED_STORED_BY_REINTERSECT}` : "";
  const fixNote = Option.isSome(githubFix) ? ` ${GITHUB_FIX_NEXT}` : "";

  return {
    status: "created",
    repository: hostedRepositorySummary(current),
    path: folder.value,
    branch: current.defaultBranch,
    headSha: Option.getOrNull(current.headSha),
    pushed: Either.isRight(pushed),
    ...Either.match(pushed, { onLeft: (pushRefusal) => ({ pushRefusal }), onRight: () => ({}) }),
    linkedAppId: Option.getOrNull(linkedAppId),
    githubUnavailableReason: Option.getOrNull(created.githubUnavailableReason),
    ...Option.match(githubFix, { onNone: () => ({}), onSome: (fix) => ({ githubFix: fix }) }),
    ...Option.match(prepared.configuration, {
      onNone: () => ({}),
      onSome: (state) => ({ workspaceConfiguration: state }),
    }),
    next: `${HOSTED_LATER_PUSHES}${storedNote}${fixNote}`,
  } satisfies CreateHostedRepositoryOutput;
});
