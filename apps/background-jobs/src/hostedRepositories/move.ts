import type {
  HostedRepositoryDeploysOutcome,
  HostedRepositoryMoveFailureReason,
  HostedRepositoryRecord,
} from "@reintersect/effect/services";
import type { MoveHostedRepositoryOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  HostedRepositories,
  HostedRepositoryGithubUnavailableError,
  HostedRepositoryLocation,
  HostedRepositoryMoveRefusedError,
  HostedRepositoryNameTakenError,
} from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Effect, Match, Option, Schema } from "effect";
import { HostedRepositoryGitError, HostedRepositoryRulesUnavailableError } from "./errors";
import { mirrorHostedRepositoryToGithub } from "./mirror";

const ANALYTICS_KIND = { AppSource: "app_source", AgentArtifact: "agent_artifact" } as const;

const moveFailureReason = (error: unknown) =>
  Match.value(error).pipe(
    Match.when(
      Schema.is(HostedRepositoryGithubUnavailableError),
      () => "github_unavailable" as const,
    ),
    Match.when(Schema.is(HostedRepositoryNameTakenError), () => "name_taken" as const),
    Match.when(Schema.is(HostedRepositoryMoveRefusedError), () => "not_movable" as const),
    Match.when(Schema.is(HostedRepositoryGitError), () => "mirror_failed" as const),
    Match.when(Schema.is(HostedRepositoryRulesUnavailableError), () => "mirror_failed" as const),
    Match.orElse(() => "unexpected" as const),
  ) satisfies HostedRepositoryMoveFailureReason;

interface CaptureMoveOptions {
  readonly memberId: string;
  readonly repository: HostedRepositoryRecord;
  readonly startedAt: number;
  readonly deploys: HostedRepositoryDeploysOutcome;
  readonly failure: Option.Option<HostedRepositoryMoveFailureReason>;
}

const captureMove = Effect.fn("hostedRepositories.captureMove")(
  function* ({ memberId, repository, startedAt, deploys, failure }: CaptureMoveOptions) {
    const db = yield* PrismaService;
    const analytics = yield* AnalyticsService;

    const member = yield* db.member.findUniqueOrThrow({
      where: { id: memberId },
      select: { userId: true },
    });
    const finishedAt = yield* Clock.currentTimeMillis;

    yield* analytics
      .forSubject({ userId: member.userId, memberId, orgId: repository.workspaceId })
      .capture("hosted_repository_moved_to_github", {
        repository_id: repository.id,
        kind: ANALYTICS_KIND[repository.kind],
        status: Option.isSome(failure) ? "failed" : "moved",
        ...Option.match(failure, {
          onNone: () => ({}),
          onSome: (reason) => ({ failure_reason: reason }),
        }),
        deploys,
        duration_ms: Math.max(0, finishedAt - startedAt),
      });
  },
  logAndIgnoreFailure({ label: "Could not capture the hosted repository move" }),
);

interface WireMovedDeploysOptions {
  readonly moved: HostedRepositoryRecord;
  readonly requested: boolean;
}

const wireMovedDeploys = Effect.fn("hostedRepositories.wireMovedDeploys")(function* ({
  moved,
  requested,
}: WireMovedDeploysOptions) {
  const repositories = yield* HostedRepositories;

  const location = Option.liftPredicate(moved.location, HostedRepositoryLocation.$is("GitHub"));

  if (!requested) return "not_requested" as const;
  if (Option.isNone(moved.linkedApp) || Option.isNone(location)) return "no_app" as const;

  return yield* repositories
    .wireDeploys({
      location: location.value,
      defaultBranch: moved.defaultBranch,
      appId: moved.linkedApp.value.appId,
    })
    .pipe(
      Effect.as("wired" as const),
      Effect.catchAll((error) =>
        Effect.logWarning("Moved the repository but couldn't wire its deploys", {
          repositoryId: moved.id,
          errorTag: error._tag,
        }).pipe(Effect.as("failed" as const)),
      ),
    );
});

interface PreparedMoveTargetOptions {
  readonly source: HostedRepositoryRecord;
  readonly owner: string;
  readonly name: string;
}

const preparedMoveTarget = Effect.fn("hostedRepositories.preparedMoveTarget")(function* ({
  source,
  owner,
  name,
}: PreparedMoveTargetOptions) {
  const repositories = yield* HostedRepositories;

  const moving = Option.filter(source.movedToId, () => source.status === "Moving");
  const target = yield* Effect.transposeMapOption(moving, repositories.find).pipe(
    Effect.map(Option.flatten),
  );
  const prepared = Option.filter(
    target,
    ({ status, location }) =>
      status === "Moving" &&
      HostedRepositoryLocation.$is("GitHub")(location) &&
      location.owner.toLowerCase() === owner.toLowerCase() &&
      location.name === name,
  );

  return yield* Option.match(prepared, {
    onNone: () =>
      Effect.fail(
        new HostedRepositoryMoveRefusedError({
          repositoryId: source.id,
          reason: "not-active",
          status: source.status,
          message: "This repository isn't moving to the GitHub repository this move prepared",
        }),
      ),
    onSome: Effect.succeed,
  });
});

export const moveHostedRepositoryToGithub = Effect.fn("hostedRepositories.moveToGithub")(function* (
  options: MoveHostedRepositoryOptions,
) {
  const repositories = yield* HostedRepositories;

  const startedAt = yield* Clock.currentTimeMillis;
  const found = yield* repositories.get(options.repositoryId);

  const moved = yield* Effect.gen(function* () {
    const source = yield* repositories.load({
      repositoryId: found.id,
      workspaceId: found.workspaceId,
      memberId: options.memberId,
    });
    const target = yield* preparedMoveTarget({ source, owner: options.owner, name: options.name });
    const { headSha } = yield* mirrorHostedRepositoryToGithub({ source, target });

    return yield* repositories.completeMove({ source, target, headSha });
  }).pipe(
    Effect.onError(() =>
      repositories.failMove(found).pipe(
        logAndIgnoreFailure({
          label: "Could not restore the source after a failed move",
          context: { repositoryId: found.id },
        }),
      ),
    ),
    Effect.tapError((error) =>
      captureMove({
        memberId: options.memberId,
        repository: found,
        startedAt,
        deploys: options.wireDeploys ? "skipped" : "not_requested",
        failure: Option.some(moveFailureReason(error)),
      }),
    ),
  );
  const deploys = yield* wireMovedDeploys({ moved, requested: options.wireDeploys });

  yield* captureMove({
    memberId: options.memberId,
    repository: moved,
    startedAt,
    deploys,
    failure: Option.none(),
  });

  return { repository: moved, deploys };
});
