import type { GithubRepositoryTarget, HostedRepositoryRecord } from "@reintersect/effect/services";
import type { AppIdPayload } from "./schemas";
import type { MoveAppSourceToGithubPayload } from "./sourceSchemas";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import {
  githubRepositoryFix,
  githubRepositoryNameCandidates,
  HostedRepositories,
  HostedRepositoryGithubUnavailableError,
  HostedRepositoryMoveInProgressError,
  HostedRepositoryMoveRefusedError,
} from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Effect, Either, Option } from "effect";
import { loadManagedApp } from "./access";
import {
  AppGithubUnavailableError,
  AppSourceMoveUnavailableError,
  AppSourceNotFoundError,
} from "./errors";
import { withAppSourceDbErrors } from "./sourceFailures";

const NOT_CONFIGURED_MESSAGE = "Reintersect can't create GitHub repositories in this environment";

export const sourceRepositoryOf = Effect.fn("apps.source.repository")(function* (appId: string) {
  const db = yield* PrismaService;
  const repositories = yield* HostedRepositories;

  const app = yield* db.app.findUnique({
    where: { id: appId },
    select: { sourceRepositoryId: true },
  });
  const repositoryId = Option.flatMapNullable(
    Option.fromNullable(app),
    ({ sourceRepositoryId }) => sourceRepositoryId,
  );
  const found = yield* Effect.transposeMapOption(repositoryId, repositories.find);

  return Option.flatten(found);
});

const moveInProgress = (repositoryId: string) =>
  new HostedRepositoryMoveInProgressError({
    repositoryId,
    message: "This app's source is already moving to GitHub",
  });

const movableSource = Effect.fn("apps.source.movable")(function* (appId: string) {
  const found = yield* sourceRepositoryOf(appId);

  if (Option.isNone(found)) return yield* new AppSourceNotFoundError({ appId });

  const source = found.value;

  if (source.location._tag === "GitHub") {
    return yield* new HostedRepositoryMoveRefusedError({
      repositoryId: source.id,
      reason: "already-on-github",
      status: source.status,
      message: "This app's source is already on GitHub",
    });
  }
  if (source.status === "Moving") return yield* moveInProgress(source.id);
  if (source.status !== "Active") {
    return yield* new HostedRepositoryMoveRefusedError({
      repositoryId: source.id,
      reason: "not-active",
      status: source.status,
      message: "This app's source can't be moved right now",
    });
  }

  return source;
});

const readyGithubTarget = Effect.fn("apps.source.readyGithubTarget")(function* (
  workspaceId: string,
) {
  const repositories = yield* HostedRepositories;

  const target = yield* repositories.githubTarget(workspaceId);

  return yield* Either.match(target, {
    onLeft: (reason) =>
      Effect.fail(
        new HostedRepositoryGithubUnavailableError({
          reason,
          message: "The workspace's GitHub organization can't receive this repository",
        }),
      ),
    onRight: Effect.succeed,
  });
});

interface SuggestedNameOptions {
  readonly app: { readonly slug: string; readonly organizationId: string };
  readonly target: GithubRepositoryTarget;
  readonly source: Option.Option<HostedRepositoryRecord>;
}

const suggestedRepositoryName = Effect.fn("apps.source.suggestedName")(function* ({
  app,
  target,
  source,
}: SuggestedNameOptions) {
  const db = yield* PrismaService;
  const repositories = yield* HostedRepositories;

  const candidates = githubRepositoryNameCandidates(app.slug);
  const reusable = Option.flatMap(source, ({ movedToId }) => movedToId);
  const rows = yield* db.hostedRepository.findMany({
    where: {
      organizationId: app.organizationId,
      provider: "GitHub",
      githubOwner: { equals: target.owner, mode: "insensitive" },
      githubName: { in: [...candidates] },
    },
    select: { id: true, githubName: true },
  });
  const [used, reused] = Array.partition(rows, ({ id }) => Option.contains(reusable, id));
  const namesOf = (owned: typeof rows) =>
    Array.filterMap(owned, ({ githubName }) =>
      Option.map(Option.fromNullable(githubName), (name) => name.toLowerCase()),
    );
  const reusedNames = namesOf(reused);
  const usedNames = namesOf(used);

  const unchecked = ({ _tag }: { readonly _tag: string }) =>
    Effect.logWarning("Could not check a suggested GitHub repository name", {
      owner: target.owner,
      failure: _tag,
    }).pipe(Effect.as(true));
  const free = (name: string) =>
    Effect.if(Array.contains(reusedNames, name), {
      onTrue: () => Effect.succeed(true),
      onFalse: () =>
        repositories.githubRepositoryExists({ target, name }).pipe(
          Effect.map((exists) => !exists),
          Effect.catchTags({
            GithubRepositoriesAppRequestError: unchecked,
            GithubRepositoriesAppNotConfiguredError: unchecked,
          }),
        ),
    });
  const unused = Array.difference(candidates, usedNames);
  const suggested = yield* Effect.findFirst(unused, free);

  return Option.getOrElse(suggested, () => Array.headNonEmpty(candidates));
});

export const appSourceGithubTarget = Effect.fn("apps.source.githubTarget")(function* ({
  appId,
}: typeof AppIdPayload.Type) {
  const repositories = yield* HostedRepositories;

  const { app } = yield* loadManagedApp({ appId });
  const [target, source] = yield* Effect.all(
    [repositories.githubTarget(app.organizationId), sourceRepositoryOf(app.id)],
    { concurrency: 2 },
  );

  if (Either.isLeft(target)) {
    const fix = yield* githubRepositoryFix(target.left);

    return { status: "unavailable" as const, ...fix };
  }

  const suggestedName = yield* suggestedRepositoryName({ app, target: target.right, source });

  return { status: "ready" as const, accountLogin: target.right.owner, suggestedName };
}, withAppSourceDbErrors);

export const moveAppSourceToGithub = Effect.fn("apps.source.moveToGithub")(function* ({
  appId,
  repositoryName,
  wireDeploys,
}: typeof MoveAppSourceToGithubPayload.Type) {
  const repositories = yield* HostedRepositories;
  const schedule = yield* BackgroundJobs;

  const { current, app } = yield* loadManagedApp({ appId });
  const movable = yield* movableSource(app.id);
  const { owner } = yield* readyGithubTarget(app.organizationId);
  const source = yield* repositories.beginMove(movable).pipe(
    Effect.catchTags({
      HostedRepositoryMoveRefusedError: (refused) =>
        Effect.fail(refused.status === "Moving" ? moveInProgress(refused.repositoryId) : refused),
      HostedRepositoryNotFoundError: () =>
        Effect.fail(new AppSourceNotFoundError({ appId: app.id })),
    }),
  );
  const moveUnavailable = () => Effect.fail(new AppSourceMoveUnavailableError({ appId: app.id }));

  return yield* Effect.gen(function* () {
    const target = yield* repositories
      .prepareMoveTarget({ source, owner, name: repositoryName })
      .pipe(
        Effect.catchTags({
          GithubRepositoriesAppRequestError: () => Effect.fail(new AppGithubUnavailableError()),
          GithubRepositoriesAppNotConfiguredError: () =>
            Effect.fail(
              new HostedRepositoryGithubUnavailableError({
                reason: "not-configured",
                message: NOT_CONFIGURED_MESSAGE,
              }),
            ),
        }),
      );

    yield* schedule("move-hosted-repository-to-github", {
      payload: {
        repositoryId: source.id,
        owner,
        name: target.name,
        wireDeploys,
        memberId: current.member.id,
      },
      idempotencyKey: `${source.id}:${createId()}`,
      attempts: 1,
    }).pipe(Effect.catchTags({ AddJobError: moveUnavailable, GetQueueError: moveUnavailable }));

    return { repositoryId: source.id, state: "Moving" as const };
  }).pipe(
    Effect.onError(() =>
      repositories.failMove(source).pipe(
        logAndIgnoreFailure({
          label: "Could not restore an app source whose move never started",
          context: { appId: app.id, repositoryId: source.id },
        }),
      ),
    ),
  );
}, withAppSourceDbErrors);
