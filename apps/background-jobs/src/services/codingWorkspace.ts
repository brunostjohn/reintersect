import type { ListAgentTasksOptions } from "#exports/services/agentTasks";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser, VercelSandbox } from "@reintersect/effect/services";
import { Effect, Layer, Ref } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { agentTaskSnapshots } from "#exports/services/agentTasks";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { CodingWorkspaceCache } from "#services/codingWorkspaceCache";
import { decodeWorkspaceConfiguration } from "#services/codingWorkspaceConfiguration";
import { CodingWorkspaceSetup } from "#services/codingWorkspaceSetup";
import { GithubCoding } from "#services/githubCoding";
import { listPreviews, showPreview, stopPreview } from "./codingPreviewRegistry";
import { publishOpenedRepositories } from "./codingWorkspaceAutoPublish";
import { type CheckoutSetupOptions, runCheckoutSetup } from "./codingWorkspaceCheckoutSetup";
import {
  commandResult,
  readCommandOutput,
  sendCommandInput,
  stopCommand,
} from "./codingWorkspaceCommandResults";
import { command, startCommand } from "./codingWorkspaceCommands";
import { submitWorkspaceConfigurationPullRequest } from "./codingWorkspaceConfigurationPullRequest";
import { deleteFile, readFile, writeFile } from "./codingWorkspaceFiles";
import { commit } from "./codingWorkspaceGit";
import { filePath } from "./codingWorkspacePaths";
import { startPreview } from "./codingWorkspacePreviews";
import { closePullRequest, markPullRequestReady } from "./codingWorkspacePullRequestLifecycle";
import { checkPullRequest } from "./codingWorkspacePullRequests";
import { diff, listRepositories, openRepository } from "./codingWorkspaceRepositories";
import { repository } from "./codingWorkspaceRepositoryResolution";
import { runRepositorySetup } from "./codingWorkspaceRepositorySetup";
import {
  assertOpenedRepositoriesPublished,
  assertRepositoriesPublished,
  salvage,
} from "./codingWorkspaceSalvage";
import { sandbox } from "./codingWorkspaceSandbox";
import { workStatus } from "./codingWorkspaceStatus";
import { submitDraftPullRequest } from "./codingWorkspaceSubmit";
import {
  CodingRepositoryAccessCache,
  type CodingSandboxLease,
  CodingSandboxLeaseCache,
  CodingTouchedRepositories,
} from "./codingWorkspaceTypes";

interface PrepareOpenRepositoryOptions {
  readonly bypassCache: boolean;
  readonly repositoryId: string;
  readonly taskId: string;
}

type TaskSnapshotOptions = Omit<ListAgentTasksOptions, "conversationId">;

const taskSnapshots = Effect.fn("codingWorkspace.taskSnapshots")(function* (
  options: TaskSnapshotOptions = {},
) {
  const { conversationId } = yield* CodingConversationContext;

  return yield* agentTaskSnapshots({ conversationId, ...options });
});

export class CodingWorkspace extends Effect.Service<CodingWorkspace>()(
  "@reintersect/background-jobs/CodingWorkspace",
  {
    effect: Effect.gen(function* () {
      const db = yield* PrismaService;
      const vercel = yield* VercelSandbox;
      const environmentVariables = yield* CodingEnvironmentVariables;
      const cache = yield* CodingWorkspaceCache;
      const setup = yield* CodingWorkspaceSetup;
      const github = yield* GithubCoding;
      const runtime = yield* CodingSandboxRuntime;
      const analytics = yield* AnalyticsService;

      const touchedRepositories = yield* Ref.make<ReadonlyMap<string, ReadonlySet<string>>>(
        new Map(),
      );
      const repositoryAccess = yield* Ref.make<ReadonlyMap<string, ReadonlySet<string>>>(new Map());
      const sandboxLeases = yield* Ref.make<ReadonlyMap<string, CodingSandboxLease>>(new Map());

      const services = Layer.mergeAll(
        Layer.succeed(PrismaService, db),
        Layer.succeed(VercelSandbox, vercel),
        Layer.succeed(CodingEnvironmentVariables, environmentVariables),
        Layer.succeed(CodingWorkspaceCache, cache),
        Layer.succeed(CodingWorkspaceSetup, setup),
        Layer.succeed(GithubCoding, github),
        Layer.succeed(CodingSandboxRuntime, runtime),
        Layer.succeed(CodingSandboxLeaseCache, sandboxLeases),
        Layer.succeed(CodingRepositoryAccessCache, repositoryAccess),
        Layer.succeed(CodingTouchedRepositories, touchedRepositories),
        Layer.succeed(AnalyticsService, analytics),
      );
      const dropSandboxLease = (conversationId: string) =>
        Ref.update(sandboxLeases, (current) => {
          const updated = new Map(current);
          updated.delete(conversationId);

          return updated;
        });
      const dropRepositoryAccess = (conversationId: string) =>
        Ref.update(repositoryAccess, (current) => {
          const updated = new Map(current);
          updated.delete(conversationId);

          return updated;
        });

      const withServices = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
        effect.pipe(Effect.provide(services));
      const updateConversation = (
        current: ReadonlyMap<string, ReadonlySet<string>>,
        conversationId: string,
        repositories: ReadonlySet<string> | undefined,
      ) => {
        const updated = new Map(current);
        if (repositories === undefined) updated.delete(conversationId);
        else updated.set(conversationId, repositories);

        return updated;
      };

      const prepareOpenRepository = Effect.fn("codingWorkspace.prepareOpenRepository")(function* ({
        bypassCache,
        repositoryId,
        taskId,
      }: PrepareOpenRepositoryOptions) {
        const opened = yield* repository({ repositoryId }, false);

        return yield* runRepositorySetup({
          bypassCache,
          repository: opened.repo,
          taskId,
          wrapper: opened.sandbox,
        }).pipe(
          Effect.ensuring(
            db.memberAgentConversationCodingSandbox
              .findUnique({ where: { id: opened.repo.sandboxId }, select: { state: true } })
              .pipe(
                Effect.flatMap((current) =>
                  opened.sandbox.stop.pipe(Effect.when(() => current?.state === "Stopped")),
                ),
                Effect.ignore,
              ),
          ),
        );
      });
      const saveRepositoryCaches = Effect.fn("codingWorkspace.saveRepositoryCaches")(function* (
        repositoryId: string,
      ) {
        const currentUser = yield* CurrentUser;
        const opened = yield* repository({ repositoryId }, false);
        yield* Effect.gen(function* () {
          if (opened.repo.cacheBypassed) return;

          const configuration = yield* opened.sandbox
            .readFile({ path: `${opened.repo.localPath}/reintersect.toml` })
            .pipe(
              Effect.flatMap(decodeWorkspaceConfiguration),
              Effect.catchTags({
                VercelSandboxFileNotFoundError: () => Effect.void,
                CodingWorkspaceConfigurationParseError: () => Effect.void,
                CodingWorkspaceConfigurationInvalidError: () => Effect.void,
                CodingWorkspaceConfigurationTooLargeError: () => Effect.void,
              }),
            );
          if (configuration === undefined || configuration.cache === undefined) return;

          yield* cache
            .save(
              {
                bypassCache: opened.repo.cacheBypassed,
                repositoryId,
                repositoryPath: opened.repo.localPath,
                sandbox: opened.sandbox,
                workspaceId: currentUser.orgId,
              },
              configuration.cache,
            )
            .pipe(Effect.ignore);
        }).pipe(
          Effect.ensuring(
            db.memberAgentConversationCodingSandbox
              .findUnique({ where: { id: opened.repo.sandboxId }, select: { state: true } })
              .pipe(
                Effect.flatMap((current) =>
                  opened.sandbox.stop.pipe(Effect.when(() => current?.state === "Stopped")),
                ),
                Effect.ignore,
              ),
          ),
        );
      });

      return {
        sandbox: (options?: Parameters<typeof sandbox>[0]) => withServices(sandbox(options)),
        repository: (options: Parameters<typeof repository>[0]) =>
          withServices(repository(options)),
        command: (commandId: string) => withServices(command(commandId)),
        filePath: (options: Parameters<typeof filePath>[0]) => withServices(filePath(options)),
        listRepositories: () => withServices(listRepositories()),
        openRepository: (
          options: Parameters<typeof openRepository>[0],
          onSetupProgress?: Parameters<typeof openRepository>[1],
        ) => withServices(openRepository(options, onSetupProgress)),
        runRepositorySetup: (options: PrepareOpenRepositoryOptions) =>
          withServices(prepareOpenRepository(options)),
        runCheckoutSetup: (options: CheckoutSetupOptions) =>
          withServices(runCheckoutSetup(options)),
        saveRepositoryCaches: (repositoryId: string) =>
          withServices(saveRepositoryCaches(repositoryId)),
        readFile: (options: Parameters<typeof readFile>[0]) => withServices(readFile(options)),
        writeFile: (options: Parameters<typeof writeFile>[0]) => withServices(writeFile(options)),
        deleteFile: (options: Parameters<typeof deleteFile>[0]) =>
          withServices(deleteFile(options)),
        diff: (options: Parameters<typeof diff>[0]) => withServices(diff(options)),
        startCommand: (options: Parameters<typeof startCommand>[0]) =>
          withServices(startCommand(options)),
        commandResult: (commandId: string) => withServices(commandResult(commandId)),
        readCommandOutput: (commandId: string, options: Parameters<typeof readCommandOutput>[1]) =>
          withServices(readCommandOutput(commandId, options)),
        sendCommandInput: (commandId: string, input: string) =>
          withServices(sendCommandInput(commandId, input)),
        stopCommand: (commandId: string) => withServices(stopCommand(commandId)),
        commit: (options: Parameters<typeof commit>[0]) => withServices(commit(options)),
        submitDraftPullRequest: (options: Parameters<typeof submitDraftPullRequest>[0]) =>
          withServices(submitDraftPullRequest(options)),
        checkPullRequest: (options: Parameters<typeof checkPullRequest>[0]) =>
          withServices(checkPullRequest(options)),
        markPullRequestReady: (options: Parameters<typeof markPullRequestReady>[0]) =>
          withServices(markPullRequestReady(options)),
        closePullRequest: (options: Parameters<typeof closePullRequest>[0]) =>
          withServices(closePullRequest(options)),
        workStatus: () => withServices(workStatus()),
        taskSnapshots: (options?: TaskSnapshotOptions) => withServices(taskSnapshots(options)),
        startPreview: (options: Parameters<typeof startPreview>[0]) =>
          withServices(startPreview(options)),
        listPreviews: () => withServices(listPreviews()),
        showPreview: (options: Parameters<typeof showPreview>[0]) =>
          withServices(showPreview(options)),
        stopPreview: (previewId: string) => withServices(stopPreview(previewId)),
        submitWorkspaceConfigurationPullRequest: (
          options: Parameters<typeof submitWorkspaceConfigurationPullRequest>[0],
        ) => withServices(submitWorkspaceConfigurationPullRequest(options)),
        publishOpenedRepositories: () => withServices(publishOpenedRepositories),
        assertOpenedRepositoriesPublished: () => withServices(assertOpenedRepositoriesPublished),
        assertTouchedRepositoriesPublished: () =>
          Effect.gen(function* () {
            const { conversationId } = yield* CodingConversationContext;
            const conversations = yield* Ref.get(touchedRepositories);

            yield* withServices(
              assertRepositoriesPublished([...(conversations.get(conversationId) ?? [])]),
            );
          }),
        touchedRepositoryIds: (conversationId: string) =>
          Ref.get(touchedRepositories).pipe(
            Effect.map((conversations) => [...(conversations.get(conversationId) ?? [])]),
          ),
        resetTouchedRepositories: (conversationId: string) =>
          Ref.update(touchedRepositories, (current) =>
            updateConversation(current, conversationId, new Set()),
          ).pipe(
            Effect.zipRight(dropSandboxLease(conversationId)),
            Effect.zipRight(dropRepositoryAccess(conversationId)),
          ),
        seedTouchedRepository: (conversationId: string, repositoryId: string) =>
          Ref.update(touchedRepositories, (current) =>
            updateConversation(
              current,
              conversationId,
              new Set([...(current.get(conversationId) ?? []), repositoryId]),
            ),
          ),
        clearTouchedRepositories: (conversationId: string) =>
          Ref.update(touchedRepositories, (current) =>
            updateConversation(current, conversationId, undefined),
          ).pipe(
            Effect.zipRight(dropSandboxLease(conversationId)),
            Effect.zipRight(dropRepositoryAccess(conversationId)),
          ),
        salvage: () => withServices(salvage),
      };
    }),
  },
) {}
