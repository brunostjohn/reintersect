import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { PrismaConnectionError, PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  AnalyticsService,
  CurrentUser,
  VercelSandbox,
  type VercelSandboxInstance,
} from "@reintersect/effect/services";
import { ConfigProvider, Effect, Layer, Option } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { BOOT_SCRIPT_PATH, SANDBOX_IMAGE_MANIFEST } from "#services/codingSandboxImage";
import { CodingWorkspaceCache } from "#services/codingWorkspaceCache";
import { CodingWorkspaceSetup } from "#services/codingWorkspaceSetup";
import { GithubCoding } from "#services/githubCoding";
import { checkPullRequest } from "./codingWorkspacePullRequests";

const SANDBOX_IMAGE = "registry.example.com/reintersect-sandbox:test";
const PROBE_STDOUT = `reintersect-boot image=test dbus=1 avahi=1 docker=1 immutable=1\n${Buffer.from(
  JSON.stringify(SANDBOX_IMAGE_MANIFEST),
).toString("base64")}`;

const sandboxRow = {
  id: "sandbox-row",
  conversationId: "conversation-1",
  vercelSandboxName: "vercel-sandbox-1",
  state: "Running",
  runtimeSessionId: "vercel-session-1",
  lifecycleRevision: 1,
  leaseCommittedAt: new Date(0),
  imageRef: SANDBOX_IMAGE,
  lastTurnAt: new Date(0),
  expiresAt: new Date(0),
};

const repositoryRow = {
  id: "repository-row",
  sandboxId: "sandbox-row",
  githubInstallationId: "installation-1",
  githubRepositoryId: "123",
  owner: "acme",
  name: "widget",
  localPath: "/reintersect/sandbox/repositories/acme-widget",
  defaultBranch: "main",
  baseSha: "base-sha",
  branchName: "reintersect/fix-command-streaming",
  publishedHeadSha: "remote-head",
  publishedSourceHeadSha: "local-head",
  pullRequestNumber: 42,
  pullRequestUrl: "https://github.com/acme/widget/pull/42",
  pullRequestState: "draft",
  configurationOfferedAt: null,
};

const pullRequestStatus = (overrides: Record<string, unknown> = {}) => ({
  repository: "acme/widget",
  number: 42,
  title: "Fix command streaming",
  url: "https://github.com/acme/widget/pull/42",
  state: "open",
  draft: false,
  branch: "reintersect/fix-command-streaming",
  headSha: "remote-head",
  mergeable: true,
  mergeableState: "clean",
  checks: { available: true, total: 0, success: 0, failure: 0, pending: 0, failing: [] },
  reviews: { approved: 0, changesRequested: 0, commented: 0, latest: [] },
  reviewComments: { count: 0, truncated: false, latest: [] },
  updatedAt: "2026-09-10T12:00:00Z",
  ...overrides,
});

interface UpdateCall {
  readonly where: Record<string, unknown>;
  readonly data: Record<string, unknown>;
}

interface WorkspaceOptions {
  readonly repo?: Record<string, unknown>;
  readonly status?: Record<string, unknown>;
  readonly commands?: Array<string>;
  readonly updates?: Array<UpdateCall>;
  readonly numbers?: Array<number>;
  readonly repositoryIds?: Array<string>;
  readonly updateFailure?: boolean;
}

const connectionFailure = new PrismaConnectionError({
  cause: new Prisma.PrismaClientKnownRequestError("Timed out fetching a connection", {
    code: "P2024",
    clientVersion: "7",
  }),
  operation: "updateMany",
  model: "MemberAgentConversationCodingRepository",
});

const commandStdout = (command: string) => {
  if (command.includes(BOOT_SCRIPT_PATH)) return PROBE_STDOUT;
  if (command.includes("tail -c +")) return "\n===\n";
  if (command === "git rev-parse HEAD") return "local-head\n";

  return "";
};

const workspaceLayer = (options: WorkspaceOptions = {}) => {
  const repo = { ...repositoryRow, ...options.repo };
  const commands = options.commands ?? [];
  const sandbox = {
    id: "vercel-sandbox-1",
    runtimeSession: Effect.succeed({
      id: "vercel-session-1",
      status: "running",
      createdAt: new Date(0),
      expiresAt: new Date(3_600_000),
    }),
    start: Effect.void,
    commitLease: Effect.void,
    extendTimeout: () => Effect.void,
    writeFile: () => Effect.void,
    writeFiles: () => Effect.void,
    executeCommand: ({ command }: { readonly command: string }) => {
      commands.push(command);
      const stdout = commandStdout(command);

      return Effect.succeed({
        commandId: `command-${commands.length}`,
        exitCode: 0,
        output: stdout,
        stderr: "",
        stdout,
      });
    },
  } as unknown as VercelSandboxInstance;

  return Layer.mergeAll(
    Layer.succeed(PrismaService, {
      memberAgentConversationCodingSandbox: {
        upsert: () => Effect.succeed(sandboxRow),
        findUnique: () => Effect.succeed(sandboxRow),
        findUniqueOrThrow: () => Effect.succeed(sandboxRow),
      },
      memberAgentConversationCodingRepository: {
        findUnique: () => Effect.succeed(repo),
        findMany: () => Effect.succeed([repo]),
        updateMany: (call: UpdateCall) =>
          options.updateFailure
            ? Effect.fail(connectionFailure)
            : Effect.sync(() => {
                options.updates?.push(call);

                return { count: 1 };
              }),
      },
    } as unknown as PrismaService),
    Layer.setConfigProvider(
      ConfigProvider.fromMap(new Map([["CODING_SANDBOX_IMAGE", SANDBOX_IMAGE]])),
    ),
    Layer.succeed(VercelSandbox, {
      createSandbox: () => Effect.succeed(sandbox),
    } as unknown as VercelSandbox),
    Layer.succeed(CodingEnvironmentVariables, {
      personalAvailable: () => Effect.succeed(true),
    } as unknown as CodingEnvironmentVariables),
    Layer.succeed(CodingWorkspaceSetup, {} as unknown as CodingWorkspaceSetup),
    Layer.succeed(GithubCoding, {
      accessRepository: () => Effect.succeed({}),
      sandboxCredential: () => Effect.succeed(Option.none()),
      readPullRequest: ({
        pullRequestNumber,
        repositoryId,
      }: {
        readonly pullRequestNumber: number;
        readonly repositoryId: string;
      }) => {
        options.numbers?.push(pullRequestNumber);
        options.repositoryIds?.push(repositoryId);

        return Effect.succeed(pullRequestStatus(options.status));
      },
    } as unknown as GithubCoding),
    CodingSandboxRuntime.Unavailable,
    Layer.succeed(CodingWorkspaceCache, {
      networkPolicy: "allow-all",
    } as unknown as CodingWorkspaceCache),
    Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
    Layer.succeed(CodingConversationContext, { conversationId: "conversation-1" }),
    Layer.succeed(AnalyticsService, {
      forSubject: () => ({
        capture: () => Effect.void,
        groupIdentify: () => Effect.void,
        identify: () => Effect.void,
      }),
    } as unknown as AnalyticsService),
  );
};

describe("checkPullRequest", () => {
  it.effect("reads the task's own pull request and records its new state", () => {
    const commands: Array<string> = [];
    const updates: Array<UpdateCall> = [];
    const numbers: Array<number> = [];

    return Effect.gen(function* () {
      const status = yield* checkPullRequest({ repositoryId: "123" });

      expect(status).toMatchObject({
        number: 42,
        ownPullRequest: true,
        localHeadPublished: true,
      });
      expect(numbers).toEqual([42]);
      expect(commands).toContain("git rev-parse HEAD");
      expect(updates).toEqual([
        {
          where: { id: "repository-row", pullRequestState: { not: "open" } },
          data: { pullRequestState: "open" },
        },
      ]);
    }).pipe(Effect.scoped, Effect.provide(workspaceLayer({ commands, updates, numbers })));
  });

  it.effect("resolves the only open repository when no repositoryId is given", () => {
    const numbers: Array<number> = [];
    const repositoryIds: Array<string> = [];

    return Effect.gen(function* () {
      const status = yield* checkPullRequest({});

      expect(status).toMatchObject({ number: 42, ownPullRequest: true });
      expect(numbers).toEqual([42]);
      expect(repositoryIds).toEqual(["123"]);
    }).pipe(Effect.scoped, Effect.provide(workspaceLayer({ numbers, repositoryIds })));
  });

  it.effect("reads the pull request of the repository a workDir selector points at", () => {
    const repositoryIds: Array<string> = [];

    return Effect.gen(function* () {
      const status = yield* checkPullRequest({
        repositoryId: "/reintersect/sandbox/repositories/acme-widget",
      });

      expect(status).toMatchObject({ number: 42, ownPullRequest: true });
      expect(repositoryIds).toEqual(["123"]);
    }).pipe(Effect.scoped, Effect.provide(workspaceLayer({ repositoryIds })));
  });

  it.effect("reads another person's pull request without touching the stored state", () => {
    const commands: Array<string> = [];
    const updates: Array<UpdateCall> = [];
    const numbers: Array<number> = [];

    return Effect.gen(function* () {
      const status = yield* checkPullRequest({ repositoryId: "123", pullRequestNumber: 77 });

      expect(status).toMatchObject({
        ownPullRequest: false,
        localHeadPublished: false,
      });
      expect(numbers).toEqual([77]);
      expect(commands).not.toContain("git rev-parse HEAD");
      expect(updates).toEqual([]);
    }).pipe(
      Effect.scoped,
      Effect.provide(
        workspaceLayer({
          commands,
          updates,
          numbers,
          status: { number: 77, branch: "feature/other-work", draft: false, state: "open" },
        }),
      ),
    );
  });

  it.effect("treats a pull request sharing the task's head ref as someone else's", () => {
    const commands: Array<string> = [];
    const updates: Array<UpdateCall> = [];
    const numbers: Array<number> = [];

    return Effect.gen(function* () {
      const status = yield* checkPullRequest({ repositoryId: "123", pullRequestNumber: 99 });

      expect(status).toMatchObject({
        number: 99,
        ownPullRequest: false,
        localHeadPublished: false,
      });
      expect(numbers).toEqual([99]);
      expect(commands).not.toContain("git rev-parse HEAD");
      expect(updates).toEqual([]);
    }).pipe(
      Effect.scoped,
      Effect.provide(
        workspaceLayer({
          commands,
          updates,
          numbers,
          status: { number: 99, branch: repositoryRow.branchName },
        }),
      ),
    );
  });

  it.effect("returns the status when storing the new state fails", () => {
    const numbers: Array<number> = [];

    return Effect.gen(function* () {
      const status = yield* checkPullRequest({ repositoryId: "123" });

      expect(status).toMatchObject({
        number: 42,
        ownPullRequest: true,
        localHeadPublished: true,
      });
      expect(numbers).toEqual([42]);
    }).pipe(Effect.scoped, Effect.provide(workspaceLayer({ numbers, updateFailure: true })));
  });

  it.effect("asks for a pull request number when this task opened none", () =>
    Effect.gen(function* () {
      const error = yield* checkPullRequest({ repositoryId: "123" }).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingActionableError",
        code: "NO_PULL_REQUEST",
        message: expect.stringContaining("Pass pullRequestNumber"),
      });
    }).pipe(Effect.scoped, Effect.provide(workspaceLayer({ repo: { pullRequestNumber: null } }))),
  );
});
