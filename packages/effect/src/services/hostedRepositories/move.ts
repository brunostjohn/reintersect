import type {
  CompleteMoveOptions,
  GithubRepositoryTarget,
  HostedRepositoryRecord,
  PrepareMoveTargetOptions,
  WireDeploysOptions,
} from "./types";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Either, Option } from "effect";
import { GithubRepositoriesApp } from "#services/githubRepositoriesApp/index";
import {
  HOSTED_REPOSITORY_APP_ID_VARIABLE,
  HOSTED_REPOSITORY_APP_TRUST_LIMIT,
  HOSTED_REPOSITORY_SWEEP_BATCH,
} from "./constants";
import {
  HostedRepositoryGithubUnavailableError,
  type HostedRepositoryMoveRefusal,
  HostedRepositoryMoveRefusedError,
} from "./errors";
import { createGithubRepositoryNamed, resolveGithubTarget } from "./githubTarget";
import { githubRepositoryBaseName } from "./naming";
import { HOSTED_REPOSITORY_SELECT, toHostedRepositoryRecord } from "./records";
import { requireHostedRepository } from "./repository";

const MOVE_REFUSALS = {
  "already-on-github": "This repository is already on GitHub",
  "not-active": "This repository can't be moved while it isn't active",
} satisfies Record<HostedRepositoryMoveRefusal, string>;

const moveRefused = (repository: HostedRepositoryRecord) => {
  const reason = repository.location._tag === "GitHub" ? "already-on-github" : "not-active";

  return new HostedRepositoryMoveRefusedError({
    repositoryId: repository.id,
    reason,
    status: repository.status,
    message: MOVE_REFUSALS[reason],
  });
};

export const beginHostedRepositoryMove = Effect.fn("hostedRepositories.beginMove")(function* (
  repository: HostedRepositoryRecord,
) {
  const db = yield* PrismaService;

  const now = new Date(yield* Clock.currentTimeMillis);

  const { count } = yield* db.hostedRepository.updateMany({
    where: { id: repository.id, provider: "CodeStorage", status: "Active" },
    data: { status: "Moving", moveStartedAt: now },
  });
  const current = yield* requireHostedRepository(repository.id);

  if (count === 0) return yield* moveRefused(current);

  return current;
});

const githubMoveTarget = Effect.fn("hostedRepositories.githubMoveTarget")(function* ({
  source,
  owner,
}: Omit<PrepareMoveTargetOptions, "name">) {
  const resolved = yield* resolveGithubTarget(source.workspaceId);

  return yield* Either.match(resolved, {
    onLeft: (reason) =>
      Effect.fail(
        new HostedRepositoryGithubUnavailableError({
          reason,
          message: "The workspace's GitHub organization can't receive this repository",
        }),
      ),
    onRight: (target) =>
      Effect.if(target.owner.toLowerCase() === owner.toLowerCase(), {
        onTrue: () => Effect.succeed(target),
        onFalse: () =>
          Effect.fail(
            new HostedRepositoryGithubUnavailableError({
              reason: "other-organization",
              message: "Repositories move only to the workspace's connected GitHub organization",
            }),
          ),
      }),
  });
});

interface ReusableTargetOptions {
  readonly source: HostedRepositoryRecord;
  readonly target: GithubRepositoryTarget;
  readonly name: string;
}

const reusableMoveTarget = Effect.fn("hostedRepositories.reusableMoveTarget")(function* ({
  source,
  target,
  name,
}: ReusableTargetOptions) {
  const db = yield* PrismaService;

  const row = yield* Effect.transposeMapOption(source.movedToId, (movedToId) =>
    db.hostedRepository.findFirst({
      where: {
        id: movedToId,
        provider: "GitHub",
        status: { in: ["Moving", "Retired"] },
        headSha: null,
        githubOwner: { equals: target.owner, mode: "insensitive" },
        githubName: githubRepositoryBaseName(name),
      },
      select: { id: true },
    }),
  );

  return Option.flatMapNullable(row, (found) => found);
});

export const prepareHostedRepositoryMoveTarget = Effect.fn("hostedRepositories.prepareMoveTarget")(
  function* ({ source, owner, name }: PrepareMoveTargetOptions) {
    const db = yield* PrismaService;

    const now = new Date(yield* Clock.currentTimeMillis);
    const target = yield* githubMoveTarget({ source, owner });
    const reusable = yield* reusableMoveTarget({ source, target, name });

    if (Option.isSome(reusable)) {
      const reopened = yield* db.hostedRepository.update({
        where: { id: reusable.value.id },
        data: { status: "Moving", moveStartedAt: now, retiredAt: null },
        select: HOSTED_REPOSITORY_SELECT,
      });

      return yield* toHostedRepositoryRecord(reopened);
    }

    const created = yield* createGithubRepositoryNamed({ target, name, exactName: true });
    const row = yield* db.$transaction(
      Effect.gen(function* () {
        const inserted = yield* db.hostedRepository.create({
          data: {
            organizationId: source.workspaceId,
            createdByMemberId: Option.getOrNull(source.createdByMemberId),
            kind: source.kind,
            provider: "GitHub",
            name: created.name,
            githubOwner: created.owner,
            githubName: created.name,
            githubRepositoryId: created.repositoryId,
            defaultBranch: source.defaultBranch,
            status: "Moving",
            moveStartedAt: now,
          },
          select: HOSTED_REPOSITORY_SELECT,
        });

        yield* db.hostedRepository.update({
          where: { id: source.id },
          data: { movedToId: inserted.id },
        });

        return inserted;
      }),
    );

    return yield* toHostedRepositoryRecord(row);
  },
);

export const completeHostedRepositoryMove = Effect.fn("hostedRepositories.completeMove")(
  function* ({ source, target, headSha }: CompleteMoveOptions) {
    const db = yield* PrismaService;

    const now = new Date(yield* Clock.currentTimeMillis);

    yield* db.$transaction(
      Effect.gen(function* () {
        const filled = yield* db.hostedRepository.updateMany({
          where: { id: target.id, status: "Moving" },
          data: {
            status: "Active",
            headSha: Option.getOrNull(headSha),
            lastPushedAt: Option.getOrNull(source.lastPushedAt),
            moveStartedAt: null,
          },
        });
        const moved = yield* db.hostedRepository.updateMany({
          where: { id: source.id, status: "Moving", movedToId: target.id },
          data: { status: "Moved", movedAt: now },
        });

        if (filled.count === 0 || moved.count === 0) return yield* moveRefused(source);

        yield* db.app.updateMany({
          where: { sourceRepositoryId: source.id },
          data: { sourceRepositoryId: target.id },
        });
      }),
    );

    return yield* requireHostedRepository(target.id);
  },
);

export const failHostedRepositoryMove = Effect.fn("hostedRepositories.failMove")(function* (
  source: HostedRepositoryRecord,
) {
  const db = yield* PrismaService;

  const now = new Date(yield* Clock.currentTimeMillis);

  yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.hostedRepository.updateMany({
        where: { id: source.id, status: "Moving" },
        data: { status: "Active", moveStartedAt: null },
      });
      yield* db.hostedRepository.updateMany({
        where: { movedFrom: { is: { id: source.id } }, status: "Moving", headSha: null },
        data: { status: "Retired", retiredAt: now, moveStartedAt: null },
      });
    }),
  );
});

export const wireHostedRepositoryDeploys = Effect.fn("hostedRepositories.wireDeploys")(function* ({
  location,
  defaultBranch,
  appId,
}: WireDeploysOptions) {
  const db = yield* PrismaService;
  const github = yield* GithubRepositoriesApp;

  const trust = { appId, repositoryId: location.repositoryId, ref: null, environment: null };
  const [existing, count] = yield* Effect.all([
    db.appGithubTrust.findFirst({ where: trust, select: { id: true } }),
    db.appGithubTrust.count({ where: { appId } }),
  ]);
  const wiring = yield* Option.match(Option.fromNullable(existing), {
    onSome: ({ id }) =>
      db.appGithubTrust
        .update({ where: { id }, data: { defaultBranch } })
        .pipe(Effect.as("existing" as const)),
    onNone: () =>
      Effect.if(count < HOSTED_REPOSITORY_APP_TRUST_LIMIT, {
        onTrue: () =>
          db.appGithubTrust
            .create({
              data: { ...trust, repository: `${location.owner}/${location.name}`, defaultBranch },
            })
            .pipe(Effect.as("added" as const)),
        onFalse: () => Effect.succeed("limit-reached" as const),
      }),
  });
  const installation = yield* github.installationFor(location.owner);

  yield* github.setRepositoryVariable({
    installationId: installation.installationId,
    repositoryId: location.repositoryId,
    owner: location.owner,
    name: location.name,
    variable: HOSTED_REPOSITORY_APP_ID_VARIABLE,
    value: appId,
  });

  return { trust: wiring };
});

export const staleHostedRepositoryMoves = Effect.fn("hostedRepositories.staleMoves")(function* (
  startedBefore: Date,
) {
  const db = yield* PrismaService;

  const rows = yield* db.hostedRepository.findMany({
    where: { provider: "CodeStorage", status: "Moving", moveStartedAt: { lt: startedBefore } },
    select: HOSTED_REPOSITORY_SELECT,
    orderBy: { moveStartedAt: "asc" },
    take: HOSTED_REPOSITORY_SWEEP_BATCH,
  });

  return yield* Effect.forEach(rows, toHostedRepositoryRecord);
});
