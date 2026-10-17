import type {
  CompleteMoveOptions,
  CreateHostedRepositoryOptions,
  GithubRepositoryNameOptions,
  HostedRepositoryCredentialsOptions,
  HostedRepositoryRecord,
  ListUsableHostedRepositoriesOptions,
  LoadHostedRepositoryOptions,
  PrepareMoveTargetOptions,
  RecordHostedPushOptions,
  WireDeploysOptions,
} from "./types";
import { PrismaService } from "@reintersect/database";
import { Context, Effect } from "effect";
import { CodeStorage } from "#services/codeStorage/index";
import { GithubRepositoriesApp } from "#services/githubRepositoriesApp/index";
import { createHostedRepository } from "./create";
import { resolveGithubTarget } from "./githubTarget";
import { listUsableHostedRepositories } from "./listing";
import {
  beginHostedRepositoryMove,
  completeHostedRepositoryMove,
  failHostedRepositoryMove,
  prepareHostedRepositoryMoveTarget,
  staleHostedRepositoryMoves,
  wireHostedRepositoryDeploys,
} from "./move";
import {
  findHostedRepository,
  hostedRepositoryCredentials,
  loadHostedRepository,
  recordHostedPush,
  requireHostedRepository,
  retireHostedRepository,
} from "./repository";
import { hostedRepositoriesDueForRetirement } from "./retention";
import { HostedRepositoryStorage } from "./storage";

export class HostedRepositories extends Effect.Service<HostedRepositories>()(
  "@reintersect/effect/services/HostedRepositories",
  {
    effect: Effect.gen(function* () {
      const db = yield* PrismaService;
      const github = yield* GithubRepositoriesApp;
      const codeStorage = yield* Effect.serviceOption(CodeStorage);

      const services = Context.make(PrismaService, db).pipe(
        Context.add(GithubRepositoriesApp, github),
        Context.add(HostedRepositoryStorage, codeStorage),
      );
      const withServices = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
        Effect.provide(effect, services);

      return {
        githubTarget: (workspaceId: string) => withServices(resolveGithubTarget(workspaceId)),
        githubRepositoryExists: ({ target, name }: GithubRepositoryNameOptions) =>
          github.repositoryExists({ ...target, name }),
        create: (options: CreateHostedRepositoryOptions) =>
          withServices(createHostedRepository(options)),
        find: (repositoryId: string) => withServices(findHostedRepository(repositoryId)),
        get: (repositoryId: string) => withServices(requireHostedRepository(repositoryId)),
        load: (options: LoadHostedRepositoryOptions) => withServices(loadHostedRepository(options)),
        listUsable: (options: ListUsableHostedRepositoriesOptions) =>
          withServices(listUsableHostedRepositories(options)),
        credentialsFor: (options: HostedRepositoryCredentialsOptions) =>
          withServices(hostedRepositoryCredentials(options)),
        recordPush: (options: RecordHostedPushOptions) => withServices(recordHostedPush(options)),
        beginMove: (repository: HostedRepositoryRecord) =>
          withServices(beginHostedRepositoryMove(repository)),
        prepareMoveTarget: (options: PrepareMoveTargetOptions) =>
          withServices(prepareHostedRepositoryMoveTarget(options)),
        completeMove: (options: CompleteMoveOptions) =>
          withServices(completeHostedRepositoryMove(options)),
        failMove: (source: HostedRepositoryRecord) =>
          withServices(failHostedRepositoryMove(source)),
        wireDeploys: (options: WireDeploysOptions) =>
          withServices(wireHostedRepositoryDeploys(options)),
        staleMoves: (startedBefore: Date) =>
          withServices(staleHostedRepositoryMoves(startedBefore)),
        dueForRetirement: withServices(hostedRepositoriesDueForRetirement),
        retire: (repository: HostedRepositoryRecord) =>
          withServices(retireHostedRepository(repository)),
      };
    }),
    dependencies: [GithubRepositoriesApp.Default],
  },
) {}
