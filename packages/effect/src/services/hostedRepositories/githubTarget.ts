import type { GithubCreatedRepository } from "#services/githubRepositoriesApp/index";
import type { GithubRepositoryUnavailableReason } from "./errors";
import type {
  GithubRepositoryFix,
  GithubRepositoryTarget,
  GithubRepositoryTargetResult,
} from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Config, Effect, Either, Option, Schema } from "effect";
import { WorkspaceIntegrationMetadataSchema } from "#schema/integrations";
import {
  GITHUB_REPOSITORIES_APP_SLUG_CONFIG,
  GithubRepositoriesApp,
} from "#services/githubRepositoriesApp/index";
import { GITHUB_APPS_BASE } from "#services/integrations/adapters/github/constants";
import { HOSTED_REPOSITORY_DESCRIPTION } from "./constants";
import { HostedRepositoryNameTakenError } from "./errors";
import { githubRepositoryBaseName, githubRepositoryNameCandidates } from "./naming";

const decodeMetadata = Schema.decodeUnknownOption(WorkspaceIntegrationMetadataSchema);

const unavailable = (reason: GithubRepositoryUnavailableReason): GithubRepositoryTargetResult =>
  Either.left(reason);

const ready = (target: GithubRepositoryTarget): GithubRepositoryTargetResult =>
  Either.right(target);

interface ConnectedIntegration {
  readonly status: string;
  readonly accountLabel: string | null;
  readonly metadata: unknown;
}

const connectedOrganization = (integration: ConnectedIntegration | null) => {
  const active = Option.filter(
    Option.fromNullable(integration),
    ({ status }) => status === "Active",
  );
  const owner = Option.flatMapNullable(active, ({ accountLabel }) => accountLabel);
  const targetType = Option.flatMap(active, ({ metadata }) => decodeMetadata(metadata)).pipe(
    Option.flatMapNullable(({ github }) => github?.targetType),
  );

  return Either.fromOption(owner, (): GithubRepositoryUnavailableReason => "not-connected").pipe(
    Either.filterOrLeft(
      () => !Option.contains(targetType, "User"),
      (): GithubRepositoryUnavailableReason => "not-organization",
    ),
  );
};

export const resolveGithubTarget = Effect.fn("hostedRepositories.githubTarget")(function* (
  workspaceId: string,
) {
  const db = yield* PrismaService;
  const github = yield* GithubRepositoriesApp;

  const integration = yield* db.workspaceIntegration.findUnique({
    where: { organizationId_provider: { organizationId: workspaceId, provider: "Github" } },
    select: { status: true, accountLabel: true, metadata: true },
  });
  const owner = connectedOrganization(integration);

  if (Either.isLeft(owner)) return unavailable(owner.left);

  return yield* github.installationFor(owner.right).pipe(
    Effect.map((installation) =>
      installation.repositorySelection === "all"
        ? ready({ installationId: installation.installationId, owner: installation.owner })
        : unavailable("selected-repositories"),
    ),
    Effect.catchTags({
      GithubRepositoriesAppNotConfiguredError: () => Effect.succeed(unavailable("not-configured")),
      GithubRepositoriesAppNotInstalledError: () =>
        Effect.succeed(unavailable("app-not-installed")),
      GithubRepositoriesAppSuspendedError: () => Effect.succeed(unavailable("suspended")),
      GithubRepositoriesAppPermissionMissingError: () =>
        Effect.succeed(unavailable("missing-permission")),
      GithubRepositoriesAppRequestError: () => Effect.succeed(unavailable("unavailable")),
    }),
  );
});

interface CreateGithubRepositoryNamedOptions {
  readonly target: GithubRepositoryTarget;
  readonly name: string;
  readonly exactName: boolean;
}

const nameTaken = ({ target, name, exactName }: CreateGithubRepositoryNamedOptions) => {
  const base = githubRepositoryBaseName(name);

  return new HostedRepositoryNameTakenError({
    owner: target.owner,
    name: base,
    message: exactName
      ? `${target.owner} already has a repository named ${base}`
      : `${target.owner} already uses every name tried for ${name}`,
  });
};

export const createGithubRepositoryNamed = Effect.fn("hostedRepositories.createGithubRepository")(
  function* (options: CreateGithubRepositoryNamedOptions) {
    const github = yield* GithubRepositoriesApp;

    const candidates = githubRepositoryNameCandidates(options.name);
    const tried = options.exactName ? Array.take(candidates, 1) : candidates;
    const created = yield* Effect.reduce(
      tried,
      Option.none<GithubCreatedRepository>(),
      (found, candidate) =>
        Option.match(found, {
          onSome: () => Effect.succeed(found),
          onNone: () =>
            github
              .createRepository({
                installationId: options.target.installationId,
                owner: options.target.owner,
                name: candidate,
                description: HOSTED_REPOSITORY_DESCRIPTION,
              })
              .pipe(
                Effect.map(Option.some),
                Effect.catchTag("GithubRepositoryNameTakenError", () => Effect.succeedNone),
              ),
        }),
    );

    return yield* Option.match(created, {
      onNone: () => Effect.fail(nameTaken(options)),
      onSome: Effect.succeed,
    });
  },
);

const FIXED_BY_INSTALLING = {
  "not-configured": false,
  "not-connected": false,
  "not-organization": false,
  "other-organization": false,
  "app-not-installed": true,
  suspended: true,
  "missing-permission": true,
  "selected-repositories": true,
  unavailable: false,
} as const satisfies Record<GithubRepositoryUnavailableReason, boolean>;

const githubRepositoriesInstallUrl = Config.nonEmptyString(
  GITHUB_REPOSITORIES_APP_SLUG_CONFIG,
).pipe(
  Effect.map((slug) => `${GITHUB_APPS_BASE}/${slug}/installations/new`),
  Effect.option,
);

export const githubRepositoryFix = Effect.fn("hostedRepositories.githubRepositoryFix")(function* (
  reason: GithubRepositoryUnavailableReason,
) {
  const url = yield* Effect.if(FIXED_BY_INSTALLING[reason], {
    onTrue: () => githubRepositoriesInstallUrl,
    onFalse: () => Effect.succeedNone,
  });

  return { reason, url: Option.getOrNull(url) } satisfies GithubRepositoryFix;
});
