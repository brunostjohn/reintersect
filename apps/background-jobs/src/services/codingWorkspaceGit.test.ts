import type { HarnessSandboxSession } from "@reintersect/effect/services";
import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  CurrentUser,
  VercelSandbox,
  type VercelSandboxInstance,
} from "@reintersect/effect/services";
import { S3TestLayer } from "@reintersect/effect/test";
import { ConfigProvider, Effect, Array as EffectArray, Layer, Option, Redacted, Ref } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingActionableError, CodingProtectedBranchError } from "#ai/tools/coding/errors";
import { COMMIT_FILE_LIMIT } from "#ai/tools/coding/schemas";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { BOOT_SCRIPT_PATH, SANDBOX_IMAGE_MANIFEST } from "#services/codingSandboxImage";
import { CodingWorkspaceCache } from "#services/codingWorkspaceCache";
import { CodingWorkspaceSetup } from "#services/codingWorkspaceSetup";
import { GithubCoding } from "#services/githubCoding";
import { publishOpenedRepositories } from "./codingWorkspaceAutoPublish";
import { commit } from "./codingWorkspaceGit";
import { repositoryPublicationIsCurrent } from "./codingWorkspaceHelpers";
import { closePullRequest, markPullRequestReady } from "./codingWorkspacePullRequestLifecycle";
import { salvage } from "./codingWorkspaceSalvage";
import { submitDraftPullRequest, withAgentAttribution } from "./codingWorkspaceSubmit";
import { CodingTouchedRepositories } from "./codingWorkspaceTypes";

interface CommandResponse {
  readonly exitCode?: number;
  readonly stdout?: string;
  readonly stderr?: string;
}

type CommandRouter = (command: string, cwd?: string) => CommandResponse | undefined;

const commandSandbox = (route: CommandRouter, commands: Array<string> = []) => {
  const executeCommand = ({
    command,
    cwd,
  }: {
    readonly command: string;
    readonly cwd?: string;
  }) => {
    commands.push(command);
    const response = route(command, cwd) ?? {};
    const stdout = response.stdout ?? "";
    const stderr = response.stderr ?? "";

    return Effect.succeed({
      commandId: `command-${commands.length}`,
      exitCode: response.exitCode ?? 0,
      output: `${stdout}${stderr}`,
      stderr,
      stdout,
    });
  };

  return {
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
    executeCommand,
    runCommand: ({
      command,
      args = [],
      cwd,
    }: {
      readonly command: string;
      readonly args?: ReadonlyArray<string>;
      readonly cwd?: string;
    }) => executeCommand({ command: [command, ...args].join(" "), cwd }),
  } as unknown as VercelSandboxInstance;
};

const SANDBOX_IMAGE = "registry.example.com/reintersect-sandbox:test";
const PROBE_STDOUT = `reintersect-boot image=test dbus=1 avahi=1 docker=1 immutable=1\n${Buffer.from(
  JSON.stringify(SANDBOX_IMAGE_MANIFEST),
).toString("base64")}`;
const BOT_EMAIL = "123+reintersect-dev[bot]@users.noreply.github.com";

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
  branchHanded: false,
  publishedHeadSha: null,
  publishedSourceHeadSha: null,
  pullRequestNumber: null,
  pullRequestUrl: null,
  pullRequestState: null,
  configurationOfferedAt: null,
};

const prismaLayer = (
  repository: Record<string, unknown> | ReadonlyArray<Record<string, unknown>> = repositoryRow,
  runningCommands = 0,
  updates: Array<unknown> = [],
) => {
  const repositories = EffectArray.ensure(repository);

  return Layer.succeed(PrismaService, {
    memberAgentConversationCodingCommand: {
      count: () => Effect.succeed(runningCommands),
    },
    memberAgentConversation: {
      findFirst: () => Effect.succeed({ id: "conversation-1", memberId: "member-1" }),
    },
    member: {
      findMany: () =>
        Effect.succeed([
          {
            id: "member-1",
            userId: "user-1",
            user: { name: "Ada Lovelace", email: "ada@example.com" },
            integrationConnections: [],
          },
        ]),
    },
    memberAgentConversationCodingSandbox: {
      upsert: () => Effect.succeed(sandboxRow),
      findUnique: () => Effect.succeed(sandboxRow),
      findUniqueOrThrow: () => Effect.succeed(sandboxRow),
    },
    memberAgentConversationCodingRepository: {
      findUnique: ({
        where: { sandboxId_githubRepositoryId: selector },
      }: {
        readonly where: {
          readonly sandboxId_githubRepositoryId: {
            readonly sandboxId: string;
            readonly githubRepositoryId: string;
          };
        };
      }) =>
        Effect.succeed(
          repositories.find(
            (row) =>
              row.sandboxId === selector.sandboxId &&
              row.githubRepositoryId === selector.githubRepositoryId,
          ) ?? null,
        ),
      findMany: () => Effect.succeed(repositories),
      update: (input: { readonly where: { readonly id: string }; readonly data: unknown }) =>
        Effect.sync(() => {
          updates.push(input);

          return repositories.find((row) => row.id === input.where.id);
        }),
    },
  } as unknown as PrismaService);
};

const touchedRepositories = () =>
  Ref.unsafeMake<ReadonlyMap<string, ReadonlySet<string>>>(new Map());

const workspaceLayer = (route: CommandRouter, commands: Array<string> = []) =>
  Layer.mergeAll(
    prismaLayer(),
    Layer.succeed(CodingTouchedRepositories, touchedRepositories()),
    Layer.setConfigProvider(
      ConfigProvider.fromMap(new Map([["CODING_SANDBOX_IMAGE", SANDBOX_IMAGE]])),
    ),
    Layer.succeed(VercelSandbox, {
      createSandbox: () => Effect.succeed(commandSandbox(route, commands)),
    } as unknown as VercelSandbox),
    Layer.succeed(CodingEnvironmentVariables, {
      personalAvailable: () => Effect.succeed(true),
    } as unknown as CodingEnvironmentVariables),
    Layer.succeed(CodingWorkspaceSetup, {} as unknown as CodingWorkspaceSetup),
    Layer.succeed(GithubCoding, {
      accessRepository: () => Effect.succeed({}),
      agentIdentity: () => Effect.succeed({ name: "Reintersect Agent", email: BOT_EMAIL }),
      sandboxCredential: () => Effect.succeed(Option.none()),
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
    S3TestLayer,
  );

const baseRoute: CommandRouter = (command) => {
  if (command.includes("tail -c +")) return { stdout: "\n===\n" };
  if (command.includes(BOOT_SCRIPT_PATH)) return { stdout: PROBE_STDOUT };
  return undefined;
};

const routed =
  (overrides: CommandRouter): CommandRouter =>
  (command) =>
    overrides(command) ?? baseRoute(command);

const COMMIT_IDENTITY_STDOUT =
  "commit-sha\tAda Lovelace\tada@example.com\t2026-09-02T10:15:30+02:00\n";

interface CommitStdout {
  readonly identity?: string;
  readonly numstat?: string;
  readonly nameStatus?: string;
}

const commitRoute = (stdout: CommitStdout): CommandRouter =>
  routed((command) => {
    if (command.includes("git show -s --format=")) {
      return {
        stdout: stdout.identity ?? COMMIT_IDENTITY_STDOUT,
        stderr: "warning: detached head advice\n",
      };
    }
    if (command.includes("git show --numstat")) return { stdout: stdout.numstat ?? "" };
    if (command.includes("git show --name-status")) return { stdout: stdout.nameStatus ?? "" };

    return undefined;
  });

describe("withAgentAttribution", () => {
  it("adds the agent session footer when the body has no attribution", () => {
    expect(
      withAgentAttribution({
        body: "## Summary\n\nShips the requested change.",
        conversationId: "c1",
      }),
    ).toContain("🤖 Generated by [Reintersect Agent](");
  });

  it("preserves a richer source conversation attribution", () => {
    const body =
      "## Summary\n\nShips the requested change.\n\n🤖 Generated by [Reintersect Agent](https://example.com/agents/c1) in [Launch plan](https://example.com/post/p1).";

    expect(withAgentAttribution({ body, conversationId: "c1" })).toBe(body);
  });
});

describe("commit", () => {
  const commitOptions = {
    repositoryId: "123",
    message: "fix(agent): keep output visible",
  };

  it.effect("rejects a message without a type and summary before touching the workspace", () =>
    Effect.gen(function* () {
      const error = yield* commit({ repositoryId: "123", message: "update stuff" }).pipe(
        Effect.flip,
      );

      expect(error).toMatchObject({
        _tag: "CodingActionableError",
        code: "INVALID_COMMIT_MESSAGE",
      });
    }).pipe(Effect.scoped, Effect.provide(workspaceLayer(() => undefined))),
  );

  it.effect("parses commit statistics from stdout despite stderr noise", () => {
    const commands: Array<string> = [];
    const layer = workspaceLayer(
      commitRoute({
        numstat: "3\t1\tsrc/a.ts\n2\t0\tsrc/b.ts\n",
        nameStatus: "M\tsrc/a.ts\nA\tsrc/b.ts\n",
      }),
      commands,
    );

    return Effect.gen(function* () {
      const result = yield* commit(commitOptions);

      expect(result).toMatchObject({
        repository: "acme/widget",
        sha: "commit-sha",
        message: commitOptions.message,
        filesChanged: 2,
        additions: 5,
        deletions: 1,
      });
      expect(result).toMatchObject({
        author: { name: "Ada Lovelace", email: "ada@example.com" },
        committedAt: "2026-09-02T10:15:30+02:00",
        filesTruncated: false,
      });
      expect(result.files).toEqual([
        {
          path: "src/a.ts",
          previousPath: undefined,
          status: "modified",
          additions: 3,
          deletions: 1,
          binary: false,
        },
        {
          path: "src/b.ts",
          previousPath: undefined,
          status: "created",
          additions: 2,
          deletions: 0,
          binary: false,
        },
      ]);
      expect(commands.some((command) => command.includes("git add -A"))).toBe(true);
    }).pipe(Effect.scoped, Effect.provide(layer));
  });

  it.effect("commits the only open repository and marks it touched without a repositoryId", () => {
    const touched = touchedRepositories();
    const layer = Layer.mergeAll(
      workspaceLayer(commitRoute({ numstat: "1\t0\tsrc/a.ts\n", nameStatus: "M\tsrc/a.ts\n" })),
      Layer.succeed(CodingTouchedRepositories, touched),
    );

    return Effect.gen(function* () {
      const result = yield* commit({ message: commitOptions.message });

      expect(result).toMatchObject({ repository: "acme/widget", sha: "commit-sha" });
      expect((yield* Ref.get(touched)).get("conversation-1")).toStrictEqual(new Set(["123"]));
    }).pipe(Effect.scoped, Effect.provide(layer));
  });

  it.effect("reports binary files with zeroed line counts", () => {
    const layer = workspaceLayer(
      commitRoute({
        numstat: "-\t-\tassets/logo.png\n",
        nameStatus: "M\tassets/logo.png\n",
      }),
    );

    return Effect.gen(function* () {
      const result = yield* commit(commitOptions);

      expect(result.files).toEqual([
        {
          path: "assets/logo.png",
          previousPath: undefined,
          status: "modified",
          additions: 0,
          deletions: 0,
          binary: true,
        },
      ]);
      expect(result).toMatchObject({ filesChanged: 1, additions: 0, deletions: 0 });
    }).pipe(Effect.scoped, Effect.provide(layer));
  });

  it.effect("resolves both rename spellings into a path and a previous path", () => {
    const layer = workspaceLayer(
      commitRoute({
        numstat: "3\t1\told/path.ts => new/path.ts\n2\t0\tsrc/{old => new}/file.ts\n",
        nameStatus: "R096\told/path.ts\tnew/path.ts\nR100\tsrc/old/file.ts\tsrc/new/file.ts\n",
      }),
    );

    return Effect.gen(function* () {
      const result = yield* commit(commitOptions);

      expect(result.files).toEqual([
        {
          path: "new/path.ts",
          previousPath: "old/path.ts",
          status: "renamed",
          additions: 3,
          deletions: 1,
          binary: false,
        },
        {
          path: "src/new/file.ts",
          previousPath: "src/old/file.ts",
          status: "renamed",
          additions: 2,
          deletions: 0,
          binary: false,
        },
      ]);
    }).pipe(Effect.scoped, Effect.provide(layer));
  });

  it.effect("caps the file listing while keeping the summary totals honest", () => {
    const changed = COMMIT_FILE_LIMIT + 3;
    const paths = Array.from({ length: changed }, (_, index) => `src/file-${index}.ts`);
    const layer = workspaceLayer(
      commitRoute({
        numstat: paths.map((path) => `1\t0\t${path}`).join("\n"),
        nameStatus: paths.map((path) => `A\t${path}`).join("\n"),
      }),
    );

    return Effect.gen(function* () {
      const result = yield* commit(commitOptions);

      expect(result.files).toHaveLength(COMMIT_FILE_LIMIT);
      expect(result.files.at(-1)).toMatchObject({
        path: `src/file-${COMMIT_FILE_LIMIT - 1}.ts`,
      });
      expect(result).toMatchObject({
        filesTruncated: true,
        filesChanged: changed,
        additions: changed,
        deletions: 0,
      });
    }).pipe(Effect.scoped, Effect.provide(layer));
  });

  it.effect("keeps the resolved human identity when the revision line is malformed", () => {
    const layer = workspaceLayer(
      commitRoute({
        identity: "commit-sha\n",
        numstat: "1\t0\tsrc/a.ts\n",
        nameStatus: "M\tsrc/a.ts\n",
      }),
    );

    return Effect.gen(function* () {
      const result = yield* commit(commitOptions);

      expect(result).toMatchObject({
        sha: "commit-sha",
        author: { name: "Ada Lovelace", email: "ada@example.com" },
      });
      expect(result.committedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u);
    }).pipe(Effect.scoped, Effect.provide(layer));
  });

  it.effect("classifies commit failures from their output", () => {
    const classify = (output: string) =>
      commit(commitOptions).pipe(
        Effect.flip,
        Effect.scoped,
        Effect.provide(
          workspaceLayer(
            routed((command) =>
              command.includes(" commit -m ") ? { exitCode: 1, stdout: output } : undefined,
            ),
          ),
        ),
      );

    return Effect.gen(function* () {
      expect(yield* classify("nothing to commit, working tree clean")).toMatchObject({
        code: "NOTHING_TO_COMMIT",
        message: "There is nothing to commit.",
        context: "nothing to commit, working tree clean",
      });
      expect(yield* classify("husky - pre-commit hook exited with code 1")).toMatchObject({
        code: "GIT_HOOK_FAILED",
        message: "A Git hook blocked the commit.",
        context: "husky - pre-commit hook exited with code 1",
      });
      expect(yield* classify("Author identity unknown")).toMatchObject({
        code: "GIT_IDENTITY_MISSING",
        message: "Git has no author set for this repository.",
      });
      expect(yield* classify("fatal: unable to write new index file")).toMatchObject({
        code: "COMMIT_FAILED",
        message: "The commit didn't complete.",
      });
    });
  });

  it.effect("keeps the staging output in context instead of the message", () =>
    Effect.gen(function* () {
      const error = yield* commit(commitOptions).pipe(Effect.flip);

      expect(error).toMatchObject({
        code: "COMMIT_FAILED",
        message: "Couldn't stage the changes for this commit.",
        context: "fatal: unable to index file",
      });
    }).pipe(
      Effect.scoped,
      Effect.provide(
        workspaceLayer(
          routed((command) =>
            command.includes("git add -A")
              ? { exitCode: 1, stdout: "fatal: unable to index file" }
              : undefined,
          ),
        ),
      ),
    ),
  );
});

const publishedRoute = routed((command) => {
  if (command.includes("git status --porcelain")) return { stdout: "" };
  if (command.includes("git rev-parse")) return { stdout: "head-sha\n" };
  if (command.includes("git rev-list --no-walk")) return { stdout: "base-sha\nhead-sha\n" };

  return undefined;
});

const pushedTarget = {
  repository: {
    repositoryId: "123",
    owner: "acme",
    name: "widget",
    fullName: "acme/widget",
    defaultBranch: "main",
    private: true,
  },
  installationId: "installation-1",
  remoteHead: Option.some("head-sha"),
  baseHead: Option.none(),
};

describe("cross-repository pull request publication", () => {
  const repositories = [
    { ...repositoryRow, pullRequestNumber: 42 },
    {
      ...repositoryRow,
      id: "second-repository-row",
      githubRepositoryId: "456",
      name: "gadget",
      localPath: "/reintersect/sandbox/repositories/acme-gadget",
      branchName: "reintersect/fix-gadget-streaming",
      pullRequestNumber: 73,
    },
  ];

  it.effect.each([
    { publication: "explicit", status: "created" },
    { publication: "explicit", status: "updated" },
    { publication: "automatic", status: "created" },
    { publication: "automatic", status: "updated" },
  ] as const)(
    "$publication publication keeps branches and $status pull requests scoped to each repository",
    ({ publication, status }) => {
      const submissions: Array<Parameters<GithubCoding["submitDraftPullRequest"]>[0]> = [];
      const targets: Array<Parameters<GithubCoding["pushTarget"]>[0]> = [];
      const updates: Array<unknown> = [];
      const workingDirectories: Array<string | undefined> = [];
      const touched = touchedRepositories();
      const openedRepositories = repositories.map((row) => ({
        ...row,
        pullRequestNumber: status === "created" ? null : row.pullRequestNumber,
      }));
      const githubRepository = (repositoryId: string) => {
        const row = repositories.find((candidate) => candidate.githubRepositoryId === repositoryId);
        if (row === undefined) throw new Error(`Unexpected repository: ${repositoryId}`);

        return {
          ...pushedTarget.repository,
          repositoryId,
          name: row.name,
          fullName: `${row.owner}/${row.name}`,
        };
      };
      const layer = Layer.mergeAll(
        workspaceLayer((command, cwd) => {
          if (command.includes("rev-parse --verify HEAD^{commit}")) workingDirectories.push(cwd);

          return publishedRoute(command);
        }),
        prismaLayer(openedRepositories, 0, updates),
        Layer.succeed(CodingTouchedRepositories, touched),
        Layer.succeed(GithubCoding, {
          accessRepository: () => Effect.succeed({}),
          agentIdentity: () => Effect.succeed({ name: "Reintersect Agent", email: BOT_EMAIL }),
          sandboxCredential: () => Effect.succeed(Option.none()),
          inspectDefaultBranch: ({ repositoryId }: { readonly repositoryId: string }) =>
            Effect.succeed({
              repository: githubRepository(repositoryId),
              baseSha: "base-sha",
              configurationPresent: true,
            }),
          pushTarget: (options: Parameters<GithubCoding["pushTarget"]>[0]) =>
            Effect.sync(() => {
              targets.push(options);

              return { ...pushedTarget, repository: githubRepository(options.repositoryId) };
            }),
          submitDraftPullRequest: (
            options: Parameters<GithubCoding["submitDraftPullRequest"]>[0],
          ) =>
            Effect.sync(() => {
              submissions.push(options);
              const number = options.repository.repositoryId === "123" ? 42 : 73;

              return {
                repository: options.repository.fullName,
                number,
                title: options.title,
                url: `https://github.com/${options.repository.fullName}/pull/${number}`,
                draft: true,
                state: "open",
                branch: options.branch,
                status,
              };
            }),
        } as unknown as GithubCoding),
      );

      return Effect.gen(function* () {
        const expected =
          publication === "explicit" ? EffectArray.reverse(repositories) : repositories;
        const published =
          publication === "explicit"
            ? yield* Effect.forEach(
                [repositories[1].githubRepositoryId, repositories[0].localPath],
                (repositoryId) =>
                  submitDraftPullRequest({
                    repositoryId,
                    title: "Fix streaming",
                    body: "Summary",
                  }),
              )
            : yield* publishOpenedRepositories;

        expect(published).toMatchObject(
          expected.map((row) => ({
            repository: `${row.owner}/${row.name}`,
            number: row.pullRequestNumber,
            url: `https://github.com/${row.owner}/${row.name}/pull/${row.pullRequestNumber}`,
            status,
          })),
        );
        expect(targets).toHaveLength(2);
        expect(targets).toMatchObject(
          expected.map((row) => ({
            repositoryId: row.githubRepositoryId,
            branch: row.branchName,
          })),
        );
        expect(submissions).toHaveLength(2);
        expect(submissions).toMatchObject(
          expected.map((row) => ({
            repository: {
              repositoryId: row.githubRepositoryId,
              fullName: `${row.owner}/${row.name}`,
            },
            branch: row.branchName,
            pullRequestNumber: status === "created" ? null : row.pullRequestNumber,
            updateContent: publication === "explicit",
          })),
        );
        expect(updates).toStrictEqual(
          expected.flatMap((row) => [
            {
              where: { id: row.id },
              data: { publishedHeadSha: "head-sha", publishedSourceHeadSha: "head-sha" },
            },
            {
              where: { id: row.id },
              data: {
                pullRequestNumber: row.pullRequestNumber,
                pullRequestUrl: `https://github.com/${row.owner}/${row.name}/pull/${row.pullRequestNumber}`,
                pullRequestState: "draft",
              },
            },
          ]),
        );
        expect(workingDirectories).toStrictEqual(expected.map((row) => row.localPath));
        expect((yield* Ref.get(touched)).get("conversation-1")).toStrictEqual(
          new Set(["123", "456"]),
        );
      }).pipe(Effect.scoped, Effect.provide(layer));
    },
  );
});

describe("submitDraftPullRequest", () => {
  it.effect("sends the resolved repository id to GitHub for a workDir selector", () => {
    const accesses: Array<string> = [];
    const bases: Array<string> = [];
    const targets: Array<string> = [];
    const touched = touchedRepositories();
    const layer = Layer.mergeAll(
      workspaceLayer(publishedRoute),
      Layer.succeed(CodingTouchedRepositories, touched),
      Layer.succeed(GithubCoding, {
        accessRepository: ({ repositoryId }: { readonly repositoryId: string }) =>
          Effect.sync(() => {
            accesses.push(repositoryId);

            return { repository: { fullName: "acme/widget" } };
          }),
        agentIdentity: () => Effect.succeed({ name: "Reintersect Agent", email: BOT_EMAIL }),
        sandboxCredential: () => Effect.succeed(Option.none()),
        inspectDefaultBranch: ({ repositoryId }: { readonly repositoryId: string }) =>
          Effect.sync(() => {
            bases.push(repositoryId);

            return {
              repository: { fullName: "acme/widget" },
              baseSha: "base-sha",
              configurationPresent: false,
            };
          }),
        pushTarget: ({ repositoryId }: { readonly repositoryId: string }) =>
          Effect.sync(() => {
            targets.push(repositoryId);

            return pushedTarget;
          }),
        submitDraftPullRequest: () =>
          Effect.succeed({
            repository: "acme/widget",
            number: 7,
            title: "Fix command streaming",
            url: "https://github.com/acme/widget/pull/7",
            draft: true,
            state: "open",
            branch: "reintersect/fix-command-streaming",
            status: "created",
          }),
      } as unknown as GithubCoding),
    );

    return Effect.gen(function* () {
      const result = yield* submitDraftPullRequest({
        repositoryId: "/reintersect/sandbox/repositories/acme-widget",
        title: "Fix command streaming",
        body: "## Summary\n\nShips the requested change.",
      });

      expect(bases).toEqual(["123"]);
      expect(targets).toEqual(["123"]);
      expect(new Set(accesses)).toStrictEqual(new Set(["123"]));
      expect(result).toMatchObject({ workspaceConfigurationOffer: { repositoryId: "123" } });
      expect((yield* Ref.get(touched)).get("conversation-1")).toStrictEqual(new Set(["123"]));
    }).pipe(Effect.scoped, Effect.provide(layer));
  });

  it.effect("pushes an empty repository's first commit instead of opening a pull request", () => {
    const commands: Array<string> = [];
    const updates: Array<unknown> = [];
    const pullRequests: Array<unknown> = [];
    const defaultBranchReads: Array<unknown> = [];
    const firstCommit = [
      "first-sha",
      "",
      "Ada Lovelace",
      "ada@example.com",
      "2026-10-16T10:00:00Z",
      "Reintersect Agent",
      BOT_EMAIL,
      "2026-10-16T10:00:01Z",
      `feat(app): scaffold the first page\n\nCo-authored-by: Reintersect Agent <${BOT_EMAIL}>\n`,
    ].join("\u0000");
    const route = routed((command) => {
      if (command.includes("rev-parse --verify HEAD^{commit}")) return { stdout: "first-sha\n" };
      if (command.includes("--diff-filter=A")) return { stdout: "" };
      if (command.includes("log -z --reverse")) return { stdout: `${firstCommit}\u0000` };

      return undefined;
    });
    const rules = {
      withdrawRequestTransformations: () => Effect.void,
      session: { addRequestTransformations: () => Promise.resolve() },
    } as unknown as HarnessSandboxSession;
    const layer = Layer.mergeAll(
      workspaceLayer(route, commands),
      prismaLayer({ ...repositoryRow, baseSha: null }, 0, updates),
      Layer.succeed(CodingConversationContext, {
        conversationId: "conversation-1",
        pushRules: Ref.unsafeMake(Option.some(rules)),
      }),
      Layer.succeed(GithubCoding, {
        accessRepository: () => Effect.succeed({ repository: { fullName: "acme/widget" } }),
        agentIdentity: () => Effect.succeed({ name: "Reintersect Agent", email: BOT_EMAIL }),
        sandboxCredential: () => Effect.succeed(Option.none()),
        inspectDefaultBranch: (input: unknown) =>
          Effect.sync(() => defaultBranchReads.push(input)).pipe(
            Effect.zipRight(Effect.dieMessage("an empty repository has no default branch to read")),
          ),
        initialPushTarget: () =>
          Effect.succeed({ ...pushedTarget, remoteHead: Option.none<string>() }),
        pushCredential: () => Effect.succeed({ token: Redacted.make("ghs_push_token") }),
        revokeCredential: () => Effect.void,
        submitDraftPullRequest: (input: unknown) =>
          Effect.sync(() => pullRequests.push(input)).pipe(
            Effect.zipRight(
              Effect.dieMessage("an empty repository has no base for a pull request"),
            ),
          ),
      } as unknown as GithubCoding),
    );

    return Effect.gen(function* () {
      const result = yield* submitDraftPullRequest({
        repositoryId: "123",
        title: "feat(app): scaffold the first page",
        body: "## Summary\n\nStarts the app.",
      });

      expect(result).toMatchObject({
        status: "initialCommit",
        repository: "acme/widget",
        branch: "main",
        url: "https://github.com/acme/widget",
        headSha: "first-sha",
      });
      expect(commands).toContain(
        "/usr/bin/git push --no-verify --no-follow-tags --recurse-submodules=no --porcelain --force-with-lease=refs/heads/main: https://github.com/acme/widget.git first-sha:refs/heads/main",
      );
      expect(pullRequests).toStrictEqual([]);
      expect(defaultBranchReads).toStrictEqual([]);
      expect(updates).toContainEqual({
        where: { id: "repository-row" },
        data: { baseSha: "first-sha", defaultBranch: "main" },
      });
    }).pipe(Effect.scoped, Effect.provide(layer));
  });
});

describe("repositoryPublicationIsCurrent", () => {
  const base = {
    status: "",
    sourceHeadSha: "head-sha",
    baseSha: "base-sha",
    publishedSourceHeadSha: "head-sha",
    pullRequestNumber: 42,
    pullRequestState: "draft",
  };

  it("accepts a clean tree already published to a pull request in any state", () => {
    expect(repositoryPublicationIsCurrent(base)).toBe(true);
    expect(repositoryPublicationIsCurrent({ ...base, pullRequestState: "open" })).toBe(true);
    expect(repositoryPublicationIsCurrent({ ...base, pullRequestState: "merged" })).toBe(true);
  });

  it("accepts a clean tree still at the base revision", () => {
    expect(
      repositoryPublicationIsCurrent({
        ...base,
        sourceHeadSha: "base-sha",
        publishedSourceHeadSha: null,
        pullRequestNumber: null,
        pullRequestState: null,
      }),
    ).toBe(true);
  });

  it("rejects dirty trees, unpublished heads, and repositories without a pull request", () => {
    expect(repositoryPublicationIsCurrent({ ...base, status: " M src/a.ts" })).toBe(false);
    expect(repositoryPublicationIsCurrent({ ...base, publishedSourceHeadSha: "older-sha" })).toBe(
      false,
    );
    expect(repositoryPublicationIsCurrent({ ...base, pullRequestNumber: null })).toBe(false);
  });

  it("treats an empty repository as current until it has commits or changes", () => {
    const unborn = {
      ...base,
      sourceHeadSha: null,
      baseSha: null,
      publishedSourceHeadSha: null,
      pullRequestNumber: null,
      pullRequestState: null,
    };

    expect(repositoryPublicationIsCurrent(unborn)).toBe(true);
    expect(repositoryPublicationIsCurrent({ ...unborn, status: "?? index.html" })).toBe(false);
    expect(repositoryPublicationIsCurrent({ ...unborn, sourceHeadSha: "first-sha" })).toBe(false);
  });
});

describe("salvage", () => {
  it.effect("leaves an empty repository's unpushed work in the sandbox", () => {
    const commands: Array<string> = [];
    const layer = Layer.mergeAll(
      workspaceLayer(
        routed((command) =>
          command.includes("git status --porcelain") ? { stdout: "?? index.html\n" } : undefined,
        ),
        commands,
      ),
      prismaLayer({ ...repositoryRow, baseSha: null }),
    );

    return Effect.gen(function* () {
      yield* salvage;

      expect(commands.some((command) => command.includes("git add -A"))).toBe(false);
      expect(commands.some((command) => command.includes("git commit"))).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(layer));
  });

  it.effect("skips clean repositories already at their base revision", () => {
    const commands: Array<string> = [];
    const layer = workspaceLayer(
      routed((command) => {
        if (command.includes("git status --porcelain")) return { stdout: "" };
        if (command.includes("git rev-parse HEAD")) return { stdout: "base-sha\n" };
        return undefined;
      }),
      commands,
    );

    return Effect.gen(function* () {
      yield* salvage;

      expect(commands.some((command) => command.includes("git commit"))).toBe(false);
      expect(commands.some((command) => command.includes("git add -A"))).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(layer));
  });

  it.effect("attributes a dirty recovery commit to the session owner and the agent", () => {
    const commands: Array<string> = [];
    const layer = workspaceLayer(
      routed((command) => {
        if (command.includes("git status --porcelain")) return { stdout: " M src/a.ts\n" };
        if (command.includes("git rev-parse HEAD")) return { stdout: "head-sha\n" };
        if (command.includes("git show -s --format=")) {
          return {
            stdout: "commit-sha\tAda Lovelace\tada@example.com\t2026-09-02T10:15:30+02:00\n",
          };
        }
        if (command.includes("git show --numstat")) return { stdout: "1\t0\tsrc/a.ts\n" };
        if (command.includes("git show --name-status")) return { stdout: "M\tsrc/a.ts\n" };

        return undefined;
      }),
      commands,
    );

    return Effect.gen(function* () {
      yield* salvage;

      const commitCommand = commands.find((command) => command.includes(" commit -m "));
      expect(commitCommand).toContain("GIT_AUTHOR_NAME='Ada Lovelace'");
      expect(commitCommand).toContain("GIT_AUTHOR_EMAIL='ada@example.com'");
      expect(commitCommand).toContain("GIT_COMMITTER_NAME='Reintersect Agent'");
      expect(commitCommand).toContain(`Co-authored-by: Reintersect Agent <${BOT_EMAIL}>`);
    }).pipe(Effect.scoped, Effect.provide(layer));
  });

  it.effect("submits the published branch tip for a merged pull request", () => {
    const commands: Array<string> = [];
    const submissions: Array<Record<string, unknown>> = [];
    const mergedRepositoryRow = {
      ...repositoryRow,
      publishedHeadSha: "remote-head",
      publishedSourceHeadSha: "head-sha",
      pullRequestNumber: 42,
      pullRequestUrl: "https://github.com/acme/widget/pull/42",
      pullRequestState: "merged",
    };
    const layer = Layer.mergeAll(
      workspaceLayer(publishedRoute, commands),
      prismaLayer(mergedRepositoryRow),
      Layer.succeed(GithubCoding, {
        accessRepository: () => Effect.succeed({ repository: { fullName: "acme/widget" } }),
        agentIdentity: () => Effect.succeed({ name: "Reintersect Agent", email: BOT_EMAIL }),
        sandboxCredential: () => Effect.succeed(Option.none()),
        inspectDefaultBranch: () =>
          Effect.succeed({
            repository: { fullName: "acme/widget" },
            baseSha: "base-sha",
            configurationPresent: true,
          }),
        pushTarget: () => Effect.succeed(pushedTarget),
        submitDraftPullRequest: (options: Record<string, unknown>) =>
          Effect.sync(() => {
            submissions.push(options);

            return {
              repository: "acme/widget",
              number: 42,
              title: "Unfinished work on reintersect/fix-command-streaming",
              url: "https://github.com/acme/widget/pull/42",
              draft: false,
              state: "merged",
              branch: "reintersect/fix-command-streaming",
              status: "updated",
            };
          }),
      } as unknown as GithubCoding),
    );

    return Effect.gen(function* () {
      yield* salvage;

      expect(submissions).toHaveLength(1);
      expect(submissions[0]).toMatchObject({
        branch: "reintersect/fix-command-streaming",
        pullRequestNumber: 42,
        publishedHeadSha: "head-sha",
      });
      expect(commands.some((command) => command.includes("git commit"))).toBe(false);
      expect(commands.some((command) => command.startsWith("git push"))).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(layer));
  });
});

describe("commit staging", () => {
  const commitOptions = { repositoryId: "123", message: "fix(agent): keep output visible" };

  it.effect("refuses to stage a new file named like a secret and names it", () => {
    const commands: Array<string> = [];
    const layer = workspaceLayer(
      routed((command) =>
        command.startsWith("git ls-files --others")
          ? { stdout: ".gh_env\u0000src/new.ts\u0000.env.example\u0000" }
          : undefined,
      ),
      commands,
    );

    return Effect.gen(function* () {
      const error = yield* commit(commitOptions).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingActionableError",
        code: "SECRET_FILES",
        message: expect.stringContaining(".gh_env"),
      });
      expect(error).toMatchObject({ message: expect.not.stringContaining(".env.example") });
      expect(commands.some((command) => command.includes("git add -A"))).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(layer));
  });

  it.effect("refuses to stage a new file whose contents look like a token", () => {
    const commands: Array<string> = [];
    const layer = workspaceLayer(
      routed((command) => {
        if (command.includes("xargs -0 -r grep")) return { stdout: "notes/handoff.txt\n" };
        if (command.startsWith("git ls-files --others")) {
          return { stdout: "notes/handoff.txt\u0000src/new.ts\u0000" };
        }

        return undefined;
      }),
      commands,
    );

    return Effect.gen(function* () {
      const error = yield* commit(commitOptions).pipe(Effect.flip);

      expect(error).toMatchObject({
        code: "SECRET_FILES",
        message: expect.stringContaining("notes/handoff.txt"),
        suggestedRecovery: expect.stringContaining(".gitignore"),
      });
      expect(commands.some((command) => command.includes("git add -A"))).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(layer));
  });
});

describe("publishOpenedRepositories", () => {
  const touchedRoute = (dirty: boolean) => {
    const replies: ReadonlyArray<readonly [string, string]> = [
      ["git status --porcelain", dirty ? " M src/a.ts\n" : ""],
      ["git log -1 --format=%s", "feat(agent): add the parser\n"],
      [
        "git show -s --format=",
        "commit-sha\tAda Lovelace\tada@example.com\t2026-09-02T10:15:30+02:00\n",
      ],
      ["git rev-list --no-walk", "base-sha\nhead-sha\n"],
      ["git rev-parse", "head-sha\n"],
    ];

    return routed((command) => {
      const reply = replies.find(([fragment]) => command.includes(fragment));

      return reply === undefined ? undefined : { stdout: reply[1] };
    });
  };

  const githubLayer = (submissions: Array<Record<string, unknown>>) =>
    Layer.succeed(GithubCoding, {
      accessRepository: () => Effect.succeed({ repository: { fullName: "acme/widget" } }),
      agentIdentity: () => Effect.succeed({ name: "Reintersect Agent", email: BOT_EMAIL }),
      sandboxCredential: () => Effect.succeed(Option.none()),
      inspectDefaultBranch: () =>
        Effect.succeed({
          repository: { fullName: "acme/widget" },
          baseSha: "base-sha",
          configurationPresent: true,
        }),
      pushTarget: () => Effect.succeed(pushedTarget),
      submitDraftPullRequest: (options: Record<string, unknown>) =>
        Effect.sync(() => {
          submissions.push(options);

          return {
            repository: "acme/widget",
            number: 42,
            title: "feat(agent): add the parser",
            url: "https://github.com/acme/widget/pull/42",
            draft: true,
            state: "open",
            branch: "reintersect/fix-command-streaming",
            status: "updated",
          };
        }),
    } as unknown as GithubCoding);

  it.effect("commits what the turn left and updates the draft without rewriting it", () => {
    const commands: Array<string> = [];
    const submissions: Array<Record<string, unknown>> = [];
    const layer = Layer.mergeAll(
      workspaceLayer(touchedRoute(true), commands),
      prismaLayer({ ...repositoryRow, pullRequestNumber: 42, publishedSourceHeadSha: "older-sha" }),
      githubLayer(submissions),
    );

    return Effect.gen(function* () {
      const published = yield* publishOpenedRepositories;

      expect(published).toStrictEqual([
        {
          repository: "acme/widget",
          number: 42,
          url: "https://github.com/acme/widget/pull/42",
          status: "updated",
          committed: true,
        },
      ]);
      expect(commands.find((command) => command.includes(" commit -m "))).toContain(
        "chore(agent): save the changes left at the end of the turn",
      );
      expect(submissions[0]).toMatchObject({
        title: "feat(agent): add the parser",
        updateContent: false,
      });
    }).pipe(Effect.scoped, Effect.provide(layer));
  });

  it.effect(
    "publishes work the harness committed with its own tools though no tool touched it",
    () => {
      const commands: Array<string> = [];
      const submissions: Array<Record<string, unknown>> = [];
      const touched = touchedRepositories();
      const layer = Layer.mergeAll(
        workspaceLayer(touchedRoute(false), commands),
        Layer.succeed(CodingTouchedRepositories, touched),
        prismaLayer(repositoryRow),
        githubLayer(submissions),
      );

      return Effect.gen(function* () {
        const untouched = (yield* Ref.get(touched)).get("conversation-1");
        const published = yield* publishOpenedRepositories;

        expect(untouched).toBeUndefined();
        expect(published).toStrictEqual([
          {
            repository: "acme/widget",
            number: 42,
            url: "https://github.com/acme/widget/pull/42",
            status: "updated",
            committed: false,
          },
        ]);
        expect(commands.some((command) => command.includes(" commit -m "))).toBe(false);
        expect(submissions).toHaveLength(1);
      }).pipe(Effect.scoped, Effect.provide(layer));
    },
  );

  it.effect("leaves a repository whose work is already published alone", () => {
    const commands: Array<string> = [];
    const submissions: Array<Record<string, unknown>> = [];
    const layer = Layer.mergeAll(
      workspaceLayer(touchedRoute(false), commands),
      prismaLayer({
        ...repositoryRow,
        pullRequestNumber: 42,
        publishedSourceHeadSha: "head-sha",
        pullRequestState: "draft",
      }),
      githubLayer(submissions),
    );

    return Effect.gen(function* () {
      expect(yield* publishOpenedRepositories).toStrictEqual([]);
      expect(submissions).toStrictEqual([]);
      expect(commands.some((command) => command.includes(" commit -m "))).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(layer));
  });

  it.effect("names running foreground commands instead of publishing half-finished work", () => {
    const submissions: Array<Record<string, unknown>> = [];
    const layer = Layer.mergeAll(
      workspaceLayer(touchedRoute(true)),
      prismaLayer(repositoryRow, 1),
      githubLayer(submissions),
    );

    return Effect.gen(function* () {
      const error = yield* publishOpenedRepositories.pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingPublishFailedError",
        reason: "commands_running",
      });
      expect(submissions).toStrictEqual([]);
    }).pipe(Effect.scoped, Effect.provide(layer));
  });

  it.effect("classifies a push the remote refused", () => {
    const layer = Layer.mergeAll(
      workspaceLayer(touchedRoute(true)),
      prismaLayer({ ...repositoryRow, pullRequestNumber: 42, publishedSourceHeadSha: "older-sha" }),
      Layer.succeed(GithubCoding, {
        accessRepository: () => Effect.succeed({ repository: { fullName: "acme/widget" } }),
        agentIdentity: () => Effect.succeed({ name: "Reintersect Agent", email: BOT_EMAIL }),
        sandboxCredential: () => Effect.succeed(Option.none()),
        inspectDefaultBranch: () =>
          Effect.succeed({
            repository: { fullName: "acme/widget" },
            baseSha: "base-sha",
            configurationPresent: true,
          }),
        pushTarget: () =>
          Effect.fail(
            new CodingProtectedBranchError({
              branch: "reintersect/fix-command-streaming",
              repository: "acme/widget",
              message: "A GitHub ruleset protects this branch.",
            }),
          ),
      } as unknown as GithubCoding),
    );

    return Effect.gen(function* () {
      const error = yield* publishOpenedRepositories.pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingPublishFailedError",
        reason: "protected",
        repository: "acme/widget",
        message: "A GitHub ruleset protects this branch.",
      });
    }).pipe(Effect.scoped, Effect.provide(layer));
  });

  it.effect("reports a secret file the push refused as a failed commit naming the file", () => {
    const layer = Layer.mergeAll(
      workspaceLayer(touchedRoute(true)),
      prismaLayer({ ...repositoryRow, pullRequestNumber: 42, publishedSourceHeadSha: "older-sha" }),
      Layer.succeed(GithubCoding, {
        accessRepository: () => Effect.succeed({ repository: { fullName: "acme/widget" } }),
        agentIdentity: () => Effect.succeed({ name: "Reintersect Agent", email: BOT_EMAIL }),
        sandboxCredential: () => Effect.succeed(Option.none()),
        inspectDefaultBranch: () =>
          Effect.succeed({
            repository: { fullName: "acme/widget" },
            baseSha: "base-sha",
            configurationPresent: true,
          }),
        pushTarget: () =>
          Effect.fail(
            new CodingActionableError({
              code: "SECRET_FILES",
              path: ".env",
              message: "Reintersect won't publish files that look like secrets: .env.",
            }),
          ),
      } as unknown as GithubCoding),
    );

    return Effect.gen(function* () {
      const error = yield* publishOpenedRepositories.pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingPublishFailedError",
        reason: "commit_failed",
        repository: "acme/widget",
        file: ".env",
      });
    }).pipe(Effect.scoped, Effect.provide(layer));
  });
});

describe("pull request lifecycle", () => {
  interface Recorded {
    readonly event: string;
    readonly properties: Record<string, unknown>;
  }

  const lifecycleLayer = (
    repositoryOverrides: Record<string, unknown>,
    calls: Array<Record<string, unknown>>,
    events: Array<Recorded>,
  ) =>
    Layer.mergeAll(
      workspaceLayer(baseRoute),
      prismaLayer({ ...repositoryRow, ...repositoryOverrides }),
      Layer.succeed(GithubCoding, {
        accessRepository: () => Effect.succeed({ repository: { fullName: "acme/widget" } }),
        sandboxCredential: () => Effect.succeed(Option.none()),
        markPullRequestReady: (options: Record<string, unknown>) =>
          Effect.sync(() => {
            calls.push({ op: "ready", ...options });

            return {
              number: 42,
              url: "https://github.com/acme/widget/pull/42",
              branch: "reintersect/fix-command-streaming",
              state: "open",
              alreadyReady: false,
            };
          }),
        closePullRequest: (options: Record<string, unknown>) =>
          Effect.sync(() => {
            calls.push({ op: "close", ...options });

            return {
              number: 42,
              url: "https://github.com/acme/widget/pull/42",
              branch: "reintersect/fix-command-streaming",
              state: "closed",
              alreadyClosed: false,
            };
          }),
      } as unknown as GithubCoding),
      Layer.succeed(AnalyticsService, {
        forSubject: () => ({
          capture: (event: string, properties: Record<string, unknown>) =>
            Effect.sync(() => {
              events.push({ event, properties });
            }),
        }),
      } as unknown as AnalyticsService),
    );

  it.effect("marks only this task's own pull request ready and records it", () => {
    const calls: Array<Record<string, unknown>> = [];
    const events: Array<Recorded> = [];

    return Effect.gen(function* () {
      const ready = yield* markPullRequestReady({});

      expect(ready).toStrictEqual({
        repository: "acme/widget",
        number: 42,
        url: "https://github.com/acme/widget/pull/42",
        branch: "reintersect/fix-command-streaming",
        draft: false,
        alreadyReady: false,
      });
      expect(calls).toMatchObject([{ op: "ready", repositoryId: "123", pullRequestNumber: 42 }]);
      expect(events).toStrictEqual([
        {
          event: "agent_coding_pull_request_marked_ready",
          properties: {
            conversation_id: "conversation-1",
            repository_id: "123",
            pull_request_number: 42,
            already_ready: false,
          },
        },
      ]);
    }).pipe(
      Effect.scoped,
      Effect.provide(
        lifecycleLayer({ pullRequestNumber: 42, pullRequestState: "draft" }, calls, events),
      ),
    );
  });

  it.effect("closes this task's own pull request with the person's reason", () => {
    const calls: Array<Record<string, unknown>> = [];
    const events: Array<Recorded> = [];

    return Effect.gen(function* () {
      const closed = yield* closePullRequest({ comment: "Superseded by #43." });

      expect(closed).toMatchObject({ number: 42, state: "closed", alreadyClosed: false });
      expect(calls).toMatchObject([
        { op: "close", pullRequestNumber: 42, comment: Option.some("Superseded by #43.") },
      ]);
      expect(events).toMatchObject([
        {
          event: "agent_coding_pull_request_closed",
          properties: { pull_request_number: 42, already_closed: false, with_comment: true },
        },
      ]);
    }).pipe(
      Effect.scoped,
      Effect.provide(
        lifecycleLayer({ pullRequestNumber: 42, pullRequestState: "draft" }, calls, events),
      ),
    );
  });

  it.effect("refuses to touch any pull request when the task has none of its own", () => {
    const calls: Array<Record<string, unknown>> = [];

    return Effect.gen(function* () {
      const ready = yield* markPullRequestReady({}).pipe(Effect.flip);
      const closed = yield* closePullRequest({}).pipe(Effect.flip);

      expect(ready).toMatchObject({ code: "NO_PULL_REQUEST" });
      expect(closed).toMatchObject({ code: "NO_PULL_REQUEST" });
      expect(calls).toStrictEqual([]);
    }).pipe(Effect.scoped, Effect.provide(lifecycleLayer({}, calls, [])));
  });
});
