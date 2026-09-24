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
import { ConfigProvider, Effect, Layer, Option, Ref } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { COMMIT_FILE_LIMIT } from "#ai/tools/coding/schemas";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { BOOT_SCRIPT_PATH, SANDBOX_IMAGE_MANIFEST } from "#services/codingSandboxImage";
import { CodingWorkspaceCache } from "#services/codingWorkspaceCache";
import { CodingWorkspaceSetup } from "#services/codingWorkspaceSetup";
import { GithubCoding } from "#services/githubCoding";
import {
  commit,
  salvage,
  submitDraftPullRequest,
  withAgentAttribution,
} from "./codingWorkspaceGit";
import { repositoryPublicationIsCurrent } from "./codingWorkspaceHelpers";
import { CodingTouchedRepositories } from "./codingWorkspaceTypes";

interface CommandResponse {
  readonly exitCode?: number;
  readonly stdout?: string;
  readonly stderr?: string;
}

type CommandRouter = (command: string) => CommandResponse | undefined;

const commandSandbox = (route: CommandRouter, commands: Array<string> = []) =>
  ({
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
      const response = route(command) ?? {};
      const stdout = response.stdout ?? "";
      const stderr = response.stderr ?? "";

      return Effect.succeed({
        commandId: `command-${commands.length}`,
        exitCode: response.exitCode ?? 0,
        output: `${stdout}${stderr}`,
        stderr,
        stdout,
      });
    },
  }) as unknown as VercelSandboxInstance;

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
  publishedHeadSha: null,
  publishedSourceHeadSha: null,
  pullRequestNumber: null,
  pullRequestUrl: null,
  pullRequestState: null,
  configurationOfferedAt: null,
};

const prismaLayer = (repository: Record<string, unknown> = repositoryRow) =>
  Layer.succeed(PrismaService, {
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
      findUnique: () => Effect.succeed(repository),
      findMany: () => Effect.succeed([repository]),
      update: () => Effect.succeed(repository),
    },
  } as unknown as PrismaService);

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

describe("submitDraftPullRequest", () => {
  it.effect("sends the resolved repository id to GitHub for a workDir selector", () => {
    const accesses: Array<string> = [];
    const bases: Array<string> = [];
    const touched = touchedRepositories();
    const layer = Layer.mergeAll(
      workspaceLayer(
        routed((command) => {
          if (command.includes("git rev-parse HEAD")) return { stdout: "head-sha\n" };
          if (command.includes("git rev-list")) return { stdout: "" };

          return undefined;
        }),
      ),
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

            return { baseSha: "base-sha", configurationPresent: false };
          }),
        publishBranch: () => Effect.succeed("remote-head"),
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
      expect(new Set(accesses)).toStrictEqual(new Set(["123"]));
      expect(result.workspaceConfigurationOffer).toMatchObject({ repositoryId: "123" });
      expect((yield* Ref.get(touched)).get("conversation-1")).toStrictEqual(new Set(["123"]));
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
});

describe("salvage", () => {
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
      yield* salvage();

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
      yield* salvage();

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
      workspaceLayer(
        routed((command) => {
          if (command.includes("git status --porcelain")) return { stdout: "" };
          if (command.includes("git rev-parse HEAD")) return { stdout: "head-sha\n" };
          if (command.includes("git rev-list")) return { stdout: "" };
          return undefined;
        }),
        commands,
      ),
      prismaLayer(mergedRepositoryRow),
      Layer.succeed(GithubCoding, {
        accessRepository: () => Effect.succeed({ repository: { fullName: "acme/widget" } }),
        agentIdentity: () => Effect.succeed({ name: "Reintersect Agent", email: BOT_EMAIL }),
        sandboxCredential: () => Effect.succeed(Option.none()),
        inspectDefaultBranch: () =>
          Effect.succeed({ baseSha: "base-sha", configurationPresent: true }),
        publishBranch: () => Effect.succeed("remote-head"),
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
      yield* salvage();

      expect(submissions).toHaveLength(1);
      expect(submissions[0]).toMatchObject({
        branch: "reintersect/fix-command-streaming",
        pullRequestNumber: 42,
        publishedHeadSha: "remote-head",
      });
      expect(commands.some((command) => command.includes("git commit"))).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(layer));
  });
});
