import type {
  GithubCreatedRepository,
  GithubRepositoriesInstallation,
  MintGithubRepositoriesTokenOptions,
  SetGithubRepositoryVariableOptions,
} from "#services/githubRepositoriesApp/index";
import {
  Array,
  Clock,
  Context,
  Duration,
  Effect,
  HashMap,
  HashSet,
  Layer,
  Redacted,
  Ref,
} from "effect";
import {
  GithubRepositoriesApp,
  GithubRepositoriesAppNotInstalledError,
  GithubRepositoriesAppRequestError,
  GithubRepositoryNameTakenError,
} from "#services/githubRepositoriesApp/index";

type GithubRepositoriesAppService = Parameters<typeof GithubRepositoriesApp.make>[0];

const TOKEN_LIFETIME = Duration.hours(1);

export interface GithubRepositoriesAppTestService {
  readonly install: (installation: GithubRepositoriesInstallation) => Effect.Effect<void>;
  readonly failInstallations: Effect.Effect<void>;
  readonly takeName: (owner: string, name: string) => Effect.Effect<void>;
  readonly created: Effect.Effect<ReadonlyArray<GithubCreatedRepository>>;
  readonly minted: Effect.Effect<ReadonlyArray<MintGithubRepositoriesTokenOptions>>;
  readonly revoked: Effect.Effect<number>;
  readonly variables: Effect.Effect<ReadonlyArray<SetGithubRepositoryVariableOptions>>;
}

export class GithubRepositoriesAppTest extends Context.Tag(
  "@reintersect/effect/testFixtures/githubRepositoriesApp",
)<GithubRepositoriesAppTest, GithubRepositoriesAppTestService>() {}

export const githubRepositoriesTestInstallation = (owner: string) =>
  ({
    installationId: `installation-${owner}`,
    owner,
    ownerType: "Organization",
    repositorySelection: "all",
    permissions: {
      administration: "write",
      contents: "write",
      workflows: "write",
      actions_variables: "write",
      metadata: "read",
    },
  }) satisfies GithubRepositoriesInstallation;

export const GithubRepositoriesAppTestLayer = Layer.unwrapEffect(
  Effect.gen(function* () {
    const installations = yield* Ref.make(HashMap.empty<string, GithubRepositoriesInstallation>());
    const unreachable = yield* Ref.make(false);
    const taken = yield* Ref.make(HashSet.empty<string>());
    const created = yield* Ref.make<ReadonlyArray<GithubCreatedRepository>>([]);
    const minted = yield* Ref.make<ReadonlyArray<MintGithubRepositoriesTokenOptions>>([]);
    const revoked = yield* Ref.make(0);
    const variables = yield* Ref.make<ReadonlyArray<SetGithubRepositoryVariableOptions>>([]);

    const mintToken = (options: MintGithubRepositoriesTokenOptions) =>
      Ref.update(minted, Array.append(options)).pipe(
        Effect.zipRight(Clock.currentTimeMillis),
        Effect.map((now) => ({
          token: Redacted.make(`test-github-token:${options.installationId}`),
          expiresAt: new Date(now + Duration.toMillis(TOKEN_LIFETIME)),
        })),
      );
    const revokeToken = () => Ref.update(revoked, (count) => count + 1);

    const service = {
      installationFor: (owner) =>
        Ref.get(unreachable).pipe(
          Effect.filterOrFail(
            (failing) => !failing,
            () =>
              new GithubRepositoriesAppRequestError({
                operation: "findInstallation",
                status: 502,
                retryable: true,
                message: "GitHub didn't answer",
              }),
          ),
          Effect.zipRight(
            Ref.get(installations).pipe(
              Effect.flatMap((found) => HashMap.get(found, owner.toLowerCase())),
              Effect.orElseFail(
                () =>
                  new GithubRepositoriesAppNotInstalledError({
                    owner,
                    message: `The Reintersect Repositories app is not installed on ${owner}`,
                  }),
              ),
            ),
          ),
        ),
      mintToken,
      revokeToken,
      scopedToken: (options) => Effect.acquireRelease(mintToken(options), revokeToken),
      createRepository: ({ installationId, owner, name }) =>
        Effect.acquireUseRelease(
          mintToken({ installationId, permissions: { administration: "write" } }),
          () =>
            Ref.modify(taken, (names) =>
              HashSet.has(names, `${owner}/${name}`)
                ? [false, names]
                : [true, HashSet.add(names, `${owner}/${name}`)],
            ).pipe(
              Effect.filterOrFail(
                (available) => available,
                () =>
                  new GithubRepositoryNameTakenError({
                    owner,
                    name,
                    message: `${owner} already has a repository named ${name}`,
                  }),
              ),
              Effect.zipRight(Ref.get(created)),
              Effect.map(
                (existing) =>
                  ({
                    repositoryId: String(1000 + existing.length),
                    owner,
                    name,
                    fullName: `${owner}/${name}`,
                    defaultBranch: "main",
                    htmlUrl: `https://github.com/${owner}/${name}`,
                  }) satisfies GithubCreatedRepository,
              ),
              Effect.tap((repository) => Ref.update(created, Array.append(repository))),
            ),
          revokeToken,
        ),
      repositoryExists: ({ owner, name }) =>
        Ref.get(taken).pipe(Effect.map((names) => HashSet.has(names, `${owner}/${name}`))),
      setRepositoryVariable: (options) => Ref.update(variables, Array.append(options)),
      installUrl: Effect.succeed(
        "https://github.com/apps/reintersect-repositories/installations/new",
      ),
    } satisfies GithubRepositoriesAppService;

    const test = {
      install: (installation) =>
        Ref.update(installations, HashMap.set(installation.owner.toLowerCase(), installation)),
      failInstallations: Ref.set(unreachable, true),
      takeName: (owner, name) => Ref.update(taken, HashSet.add(`${owner}/${name}`)),
      created: Ref.get(created),
      minted: Ref.get(minted),
      revoked: Ref.get(revoked),
      variables: Ref.get(variables),
    } satisfies GithubRepositoriesAppTestService;

    return Layer.merge(
      Layer.succeed(GithubRepositoriesApp, GithubRepositoriesApp.make(service)),
      Layer.succeed(GithubRepositoriesAppTest, test),
    );
  }),
);
