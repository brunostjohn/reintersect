import type { OpenedRepository } from "#ai/tools/coding/schemas";
import type { CodingRuntimeSchedulingService } from "#services/codingRuntimeScheduling";
import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  CurrentUser,
  VercelSandbox,
  type VercelSandboxInstance,
} from "@reintersect/effect/services";
import { ConfigProvider, Effect, Exit, Layer, Option, Redacted, Ref } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import {
  CodingActionableError,
  CodingEnvironmentUnavailableError,
  CodingGithubUnavailableError,
  CodingRepositoryNotFoundError,
} from "#ai/tools/coding/errors";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import { BOOT_SCRIPT_PATH, SANDBOX_IMAGE_MANIFEST } from "#services/codingSandboxImage";
import { CodingWorkspaceCache } from "#services/codingWorkspaceCache";
import { CodingWorkspaceSetup } from "#services/codingWorkspaceSetup";
import { GithubCoding } from "#services/githubCoding";
import { CodingWorkspace } from "./codingWorkspace";
import { diff, listRepositories, openRepository } from "./codingWorkspaceRepositories";
import { repository, resolveWorkspacePath } from "./codingWorkspaceRepositoryResolution";
import { CodingRepositoryAccessCache } from "./codingWorkspaceTypes";
import { assertBranchWritable } from "./githubCodingBranches";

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
  branchHanded: false,
  publishedHeadSha: null,
  publishedSourceHeadSha: null,
  pullRequestNumber: null,
  pullRequestUrl: null,
  pullRequestState: null,
  cacheBypassed: false,
};

const secondRepositoryRow = {
  ...repositoryRow,
  id: "repository-row-2",
  githubRepositoryId: "456",
  owner: "acme",
  name: "widget2",
  localPath: "/reintersect/sandbox/repositories/acme-widget2",
  branchName: "reintersect/second-repository",
};

interface RepositoryLookup {
  readonly where: {
    readonly sandboxId_githubRepositoryId: { readonly githubRepositoryId: string };
  };
}

interface SetupTaskRow {
  readonly id: string;
  readonly state: string;
}

interface TaskRow {
  id: string;
  state: string;
  summary: string | null;
  continuationState: string;
  conversationId: string;
  kind: string;
  description: string;
}

interface FixtureOptions {
  readonly accessCache?: Ref.Ref<ReadonlyMap<string, ReadonlySet<string>>>;
  readonly accessRevoked?: boolean;
  readonly cacheBypassed?: boolean;
  readonly analyticsFails?: boolean;
  readonly cloneFails?: "empty" | "populated";
  readonly created?: boolean;
  readonly initiallyOpen?: boolean;
  readonly latestSetupTask?: SetupTaskRow | null;
  readonly repositories?: ReadonlyArray<typeof repositoryRow>;
  readonly probe?: string;
  readonly schedulingFails?: boolean;
  readonly writeFile?: (path: string) => Effect.Effect<void>;
}

const openFixture = (options: FixtureOptions = {}) => {
  const accessed: Array<string> = [];
  const commands: Array<string> = [];
  const clones: Array<string> = [];
  const events: Array<{ event: string; properties: unknown }> = [];
  const updates: Array<boolean> = [];
  const saves: Array<string> = [];
  const prepared: Array<boolean | undefined> = [];
  const scheduled: Array<Record<string, unknown>> = [];
  const tasks: Array<TaskRow> = [];
  const latestSetupTask =
    options.latestSetupTask === undefined
      ? { id: "setup-task-0", state: "Completed" }
      : options.latestSetupTask;
  const exists = Ref.unsafeMake(options.initiallyOpen ?? true);
  const repositories = options.repositories ?? [repositoryRow];
  const persisted = Ref.unsafeMake({
    ...repositoryRow,
    cacheBypassed: options.cacheBypassed ?? false,
  });
  const globalIdentity = { name: "", email: "" };
  const leasedRow =
    options.created === true ? { ...sandboxRow, leaseCommittedAt: null } : sandboxRow;
  const commandStdout = (command: string) => {
    if (command.includes(BOOT_SCRIPT_PATH)) return options.probe ?? PROBE_STDOUT;
    if (command.startsWith("printf")) return `${globalIdentity.name}\n${globalIdentity.email}\n`;
    if (command === "git rev-parse HEAD") return "base-sha\n";

    return "";
  };
  const sandbox = {
    id: "vercel-sandbox-1",
    created: options.created ?? false,
    runtimeSession: Effect.succeed({
      id: "vercel-session-1",
      status: "running",
      createdAt: new Date(0),
      expiresAt: new Date(3_600_000),
    }),
    start: Effect.void,
    stop: Effect.void,
    deleteFile: () => Effect.void,
    readFile: () => Effect.succeed('version = 1\n[[cache]]\nname = "build"\npaths = ["build"]\n'),
    commitLease: Effect.void,
    extendTimeout: () => Effect.void,
    writeFile: ({ path }: { readonly path: string }) => options.writeFile?.(path) ?? Effect.void,
    writeFiles: () => Effect.void,
    runCommand: ({ args = [] }: { readonly args?: ReadonlyArray<string> }) =>
      Effect.sync(() => {
        if (args[0] === "clone") clones.push(args[args.indexOf("--") + 1] ?? "");

        const failedClone = args[0] === "clone" && options.cloneFails !== undefined;
        const listsEveryHead = args[0] === "ls-remote" && args.length === 3;
        const stdout =
          listsEveryHead && options.cloneFails === "populated" ? "abc123\trefs/heads/main\n" : "";

        return {
          commandId: "git",
          exitCode: failedClone ? 128 : 0,
          output: "",
          stderr: "",
          stdout,
        };
      }),
    executeCommand: ({ command }: { readonly command: string }) => {
      commands.push(command);
      const written =
        /^git config --global user\.name '(.+)' && git config --global user\.email '(.+)'$/u.exec(
          command,
        );
      if (written !== null) Object.assign(globalIdentity, { name: written[1], email: written[2] });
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
  const github = {
    assertBranchWritable,
    agentIdentity: () =>
      Effect.succeed({
        name: "Reintersect Agent",
        email: "123+reintersect-dev[bot]@users.noreply.github.com",
      }),
    accessRepository: ({ repositoryId }: { readonly repositoryId: string }) =>
      Effect.suspend(() => {
        accessed.push(repositoryId);

        return options.accessRevoked === true
          ? Effect.fail(
              new CodingRepositoryNotFoundError({
                repositoryId,
                message: "Reintersect doesn't have access to this repository on GitHub.",
              }),
            )
          : Effect.succeed({
              repository: {
                repositoryId,
                owner: "acme",
                name: "widget",
                fullName: "acme/widget",
                defaultBranch: "main",
                private: true,
              },
              accessToken: "installation-token",
              installationId: "installation-1",
            });
      }),
    sandboxCredential: () => Effect.succeed(Option.none()),
    readCredential: () => Effect.succeed({ token: Redacted.make("ghs_read") }),
    revokeCredential: () => Effect.void,
  } as unknown as GithubCoding;
  const accessCacheLayer =
    options.accessCache === undefined
      ? Layer.empty
      : Layer.succeed(CodingRepositoryAccessCache, options.accessCache);
  const schedulingLayer = Layer.succeed(CodingRuntimeScheduling, {
    resumeCommandWatches: () => Effect.void,
    scheduleContinuations: () => Effect.void,
    scheduleRepositorySetup: (payload: Record<string, unknown>) =>
      Effect.suspend(() => {
        scheduled.push(payload);

        return options.schedulingFails === true
          ? Effect.fail("enqueue-failed" as const)
          : Effect.void;
      }),
  } as unknown as CodingRuntimeSchedulingService);
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      $transaction: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
      $queryRawUnsafe: () => Effect.succeed([]),
      memberAgentConversationCodingSandboxSecret: {
        findUnique: () => Effect.succeed({ sandboxId: "sandbox-row" }),
      },
      memberAgentConversationCodingPreview: {
        findMany: () => Effect.succeed([]),
        updateMany: () => Effect.succeed({ count: 0 }),
      },
      memberAgentConversationCodingSandbox: {
        upsert: () => Effect.succeed(leasedRow),
        findFirst: () => Effect.succeed(leasedRow),
        findUnique: () => Effect.succeed(leasedRow),
        findUniqueOrThrow: () => Effect.succeed(leasedRow),
        update: () => Effect.succeed(leasedRow),
      },
      memberAgentConversationCodingRepository: {
        findUnique: ({ where }: RepositoryLookup) =>
          Effect.gen(function* () {
            const open = yield* Ref.get(exists);
            if (!open) return null;

            const current = yield* Ref.get(persisted);
            const requested = where.sandboxId_githubRepositoryId.githubRepositoryId;
            if (requested === current.githubRepositoryId) return current;

            return repositories.find((row) => row.githubRepositoryId === requested) ?? null;
          }),
        findMany: () => Effect.succeed(repositories),
        create: ({ data }: { readonly data: { readonly cacheBypassed: boolean } }) =>
          Ref.updateAndGet(persisted, (row) => ({ ...row, ...data })).pipe(
            Effect.tap(() => Ref.set(exists, true)),
          ),
        update: ({ data }: { readonly data: Partial<typeof repositoryRow> }) =>
          Ref.updateAndGet(persisted, (row) => ({ ...row, ...data })),
        updateMany: ({ data }: { readonly data: { readonly cacheBypassed: boolean } }) =>
          Effect.gen(function* () {
            const current = yield* Ref.get(persisted);
            if (current.cacheBypassed === data.cacheBypassed) return { count: 0 };

            updates.push(data.cacheBypassed);
            yield* Ref.set(persisted, { ...current, ...data });
            return { count: 1 };
          }),
      },
      memberAgentConversationCodingReviewSnapshot: {
        deleteMany: () => Effect.succeed({ count: 0 }),
      },
      memberAgentConversationCodingCommand: {
        count: () => Effect.succeed(0),
      },
      memberAgentConversationTask: {
        create: ({ data }: { readonly data: Record<string, unknown> }) =>
          Effect.sync(() => {
            const row = {
              id: `task-${tasks.length + 1}`,
              state: "Running",
              summary: null,
              ...data,
            } as TaskRow;
            tasks.push(row);

            return row;
          }),
        findFirst: ({ where }: { readonly where: { readonly state?: string } }) =>
          Effect.succeed(
            where.state === undefined || latestSetupTask?.state === where.state
              ? latestSetupTask
              : null,
          ),
        findUniqueOrThrow: ({ where }: { readonly where: { readonly id: string } }) =>
          Effect.succeed(tasks.find((task) => task.id === where.id)),
        updateMany: ({
          where,
          data,
        }: {
          readonly where: { readonly id: string; readonly state?: string };
          readonly data: Record<string, unknown>;
        }) =>
          Effect.sync(() => {
            const row = tasks.find(
              (task) =>
                task.id === where.id && (where.state === undefined || task.state === where.state),
            );
            if (row === undefined) return { count: 0 };
            Object.assign(row, data);

            return { count: 1 };
          }),
        update: ({
          where,
          data,
        }: {
          readonly where: { readonly id: string };
          readonly data: Record<string, unknown>;
        }) =>
          Effect.sync(() => {
            const row = tasks.find((task) => task.id === where.id);
            if (row !== undefined) Object.assign(row, data);

            return row;
          }),
      },
      memberAgentConversationEvent: {
        findFirst: () => Effect.succeed(null),
        create: () => Effect.succeed({ id: "event-1" }),
      },
      memberAgentConversationSystemEvent: {
        create: () => Effect.succeed({ id: "system-event-1" }),
      },
      $queryRaw: () => Effect.succeed([{ created: 0 }]),
      memberAgentConversationState: {
        updateMany: () => Effect.succeed({ count: 1 }),
      },
    } as unknown as PrismaService),
    Layer.succeed(VercelSandbox, {
      createSandbox: () => Effect.succeed(sandbox),
    } as unknown as VercelSandbox),
    Layer.succeed(CodingEnvironmentVariables, {
      personalAvailable: () => Effect.succeed(true),
    } as unknown as CodingEnvironmentVariables),
    Layer.succeed(CodingWorkspaceSetup, {
      prepare: ({ bypassCache }: { readonly bypassCache?: boolean }) =>
        Effect.sync(() => {
          prepared.push(bypassCache);
          return {
            cache: [{ cacheName: "build", state: "skipped", reason: "model_bypass" }],
            steps: [],
            warnings: [],
          };
        }),
    } as unknown as CodingWorkspaceSetup),
    Layer.succeed(CodingWorkspaceCache, {
      networkPolicy: "allow-all",
      save: ({ repositoryId }: { readonly repositoryId: string }) =>
        Effect.sync(() => {
          saves.push(repositoryId);
          return [];
        }),
    } as unknown as CodingWorkspaceCache),
    Layer.setConfigProvider(
      ConfigProvider.fromMap(new Map([["CODING_SANDBOX_IMAGE", SANDBOX_IMAGE]])),
    ),
    Layer.succeed(GithubCoding, github),
    accessCacheLayer,
    schedulingLayer,
    CodingSandboxRuntime.Unavailable,
    Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
    Layer.succeed(CodingConversationContext, { conversationId: "conversation-1" }),
    Layer.succeed(AnalyticsService, {
      forSubject: () => ({
        capture: (event: string, properties: unknown) =>
          Effect.gen(function* () {
            events.push({ event, properties });
            if (options.analyticsFails) return yield* Effect.die("analytics unavailable");
          }),
        groupIdentify: () => Effect.void,
        identify: () => Effect.void,
      }),
    } as unknown as AnalyticsService),
  );

  return {
    accessed,
    clones,
    commands,
    events,
    updates,
    saves,
    prepared,
    persisted,
    scheduled,
    tasks,
    layer,
  };
};

describe("resolveWorkspacePath", () => {
  it.effect("resolves a relative path against the only open repository", () => {
    const fixture = openFixture();

    return Effect.gen(function* () {
      const resolved = yield* resolveWorkspacePath({
        sandboxId: "sandbox-row",
        requested: "src/index.ts",
      });

      expect(resolved.absolute).toBe("/reintersect/sandbox/repositories/acme-widget/src/index.ts");
      expect(Option.map(resolved.repository, (repo) => repo.githubRepositoryId)).toStrictEqual(
        Option.some("123"),
      );
      expect(resolved.root).toBe("/reintersect/sandbox/repositories/acme-widget");
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("resolves a relative path from the workspace root when several are open", () => {
    const fixture = openFixture({ repositories: [repositoryRow, secondRepositoryRow] });

    return Effect.gen(function* () {
      const resolved = yield* resolveWorkspacePath({
        sandboxId: "sandbox-row",
        requested: "src/index.ts",
      });

      expect(resolved.absolute).toBe("/reintersect/sandbox/src/index.ts");
      expect(resolved.repository).toStrictEqual(Option.none());
      expect(resolved.root).toBe("/reintersect/sandbox");
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("matches the repository whose workDir owns the path, not a shared prefix", () => {
    const fixture = openFixture({ repositories: [repositoryRow, secondRepositoryRow] });

    return Effect.gen(function* () {
      const resolved = yield* resolveWorkspacePath({
        sandboxId: "sandbox-row",
        requested: "/reintersect/sandbox/repositories/acme-widget2/README.md",
      });

      expect(Option.map(resolved.repository, (repo) => repo.githubRepositoryId)).toStrictEqual(
        Option.some("456"),
      );
      expect(resolved.root).toBe("/reintersect/sandbox/repositories/acme-widget2");
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("matches a repository workDir itself", () => {
    const fixture = openFixture({ repositories: [repositoryRow, secondRepositoryRow] });

    return Effect.gen(function* () {
      const resolved = yield* resolveWorkspacePath({
        sandboxId: "sandbox-row",
        requested: "/reintersect/sandbox/repositories/acme-widget",
      });

      expect(Option.map(resolved.repository, (repo) => repo.githubRepositoryId)).toStrictEqual(
        Option.some("123"),
      );
      expect(resolved.absolute).toBe("/reintersect/sandbox/repositories/acme-widget");
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("leaves a path outside every repository at the workspace root", () => {
    const fixture = openFixture();

    return Effect.gen(function* () {
      const resolved = yield* resolveWorkspacePath({
        sandboxId: "sandbox-row",
        requested: "/tmp/out.pdf",
      });

      expect(resolved.repository).toStrictEqual(Option.none());
      expect(resolved.root).toBe("/reintersect/sandbox");
      expect(resolved.absolute).toBe("/tmp/out.pdf");
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });
});

describe("repository selector", () => {
  it.effect("returns the only open repository when the selector is omitted", () => {
    const fixture = openFixture();

    return Effect.gen(function* () {
      const opened = yield* repository({});

      expect(opened.repo.githubRepositoryId).toBe("123");
      expect(fixture.accessed).toStrictEqual(["123"]);
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("fails when the selector is omitted and nothing is open", () => {
    const fixture = openFixture({ repositories: [] });

    return Effect.gen(function* () {
      const exit = yield* Effect.exit(repository({}));

      expect(exit).toStrictEqual(
        Exit.fail(
          new CodingActionableError({
            code: "REPOSITORY_NOT_OPEN",
            message: "No repository is open.",
            suggestedRecovery: "Call OpenRepository first.",
          }),
        ),
      );
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("asks for a selector when several repositories are open", () => {
    const fixture = openFixture({ repositories: [repositoryRow, secondRepositoryRow] });

    return Effect.gen(function* () {
      const exit = yield* Effect.exit(repository({}));

      expect(exit).toStrictEqual(
        Exit.fail(
          new CodingActionableError({
            code: "REPOSITORY_AMBIGUOUS",
            message: "Several repositories are open, so repositoryId is required.",
            acceptedForms: [
              "123 (acme/widget, /reintersect/sandbox/repositories/acme-widget)",
              "456 (acme/widget2, /reintersect/sandbox/repositories/acme-widget2)",
            ],
            suggestedRecovery: "Pass the repository ID or its workDir from OpenRepository.",
          }),
        ),
      );
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("accepts a path inside an open repository", () => {
    const fixture = openFixture();

    return Effect.gen(function* () {
      const opened = yield* repository({
        repositoryId: "/reintersect/sandbox/repositories/acme-widget/apps/x",
      });

      expect(opened.repo.githubRepositoryId).toBe("123");
      expect(fixture.accessed).toStrictEqual(["123"]);
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("lists the open repositories when no workDir contains the path", () => {
    const fixture = openFixture();

    return Effect.gen(function* () {
      const exit = yield* Effect.exit(
        repository({ repositoryId: "/reintersect/sandbox/repositories/nope" }),
      );

      expect(exit).toStrictEqual(
        Exit.fail(
          new CodingActionableError({
            code: "REPOSITORY_NOT_OPEN",
            message:
              'No open repository contains the path "/reintersect/sandbox/repositories/nope".',
            acceptedForms: ["123 (acme/widget, /reintersect/sandbox/repositories/acme-widget)"],
            suggestedRecovery:
              "Pass the repository ID or a path inside its workDir, or open the repository first.",
          }),
        ),
      );
      expect(fixture.accessed).toStrictEqual([]);
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("offers no accepted forms when nothing is open", () => {
    const fixture = openFixture({ repositories: [], initiallyOpen: false });

    return Effect.gen(function* () {
      const exit = yield* Effect.exit(repository({ repositoryId: "999" }));

      expect(exit).toStrictEqual(
        Exit.fail(
          new CodingActionableError({
            code: "REPOSITORY_NOT_OPEN",
            message: 'No open repository has the ID "999".',
            suggestedRecovery: "Call OpenRepository first.",
          }),
        ),
      );
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("accepts a GitHub repository ID", () => {
    const fixture = openFixture();

    return Effect.gen(function* () {
      const opened = yield* repository({ repositoryId: "123" });

      expect(opened.repo.githubRepositoryId).toBe("123");
      expect(fixture.accessed).toStrictEqual(["123"]);
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("lists the open repositories when the ID is not open", () => {
    const fixture = openFixture();

    return Effect.gen(function* () {
      const exit = yield* Effect.exit(repository({ repositoryId: "999" }));

      expect(exit).toStrictEqual(
        Exit.fail(
          new CodingActionableError({
            code: "REPOSITORY_NOT_OPEN",
            message: 'No open repository has the ID "999".',
            acceptedForms: ["123 (acme/widget, /reintersect/sandbox/repositories/acme-widget)"],
            suggestedRecovery:
              "Pass the repository ID or a path inside its workDir, or open the repository first.",
          }),
        ),
      );
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });
});

describe("diff", () => {
  it.effect("compares the semantic branch against its base in branch mode", () => {
    const fixture = openFixture();

    return Effect.gen(function* () {
      const result = yield* diff({ repositoryId: "123", mode: "branch" });

      expect(result).toStrictEqual({
        changes: [],
        summary: "No changes.",
        mode: "branch",
        baseSha: "base-sha",
      });
      expect(fixture.commands.at(-1)).toBe("git diff --no-ext-diff --binary 'base-sha' HEAD -- .");
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("defaults to the working tree including untracked files", () => {
    const fixture = openFixture();

    return Effect.gen(function* () {
      const result = yield* diff({ repositoryId: "123" });

      expect(result).toMatchObject({ mode: "working-tree", baseSha: undefined });
      expect(fixture.commands.at(-1)).toContain("git add --intent-to-add --all");
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("revalidates repository access on GitHub before reading the diff", () => {
    const fixture = openFixture();

    return Effect.gen(function* () {
      yield* diff({ repositoryId: "123" });

      expect(fixture.accessed).toContain("123");
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("revalidates once per turn while the access cache holds the repository", () => {
    const accessCache = Ref.unsafeMake<ReadonlyMap<string, ReadonlySet<string>>>(new Map());
    const fixture = openFixture({ accessCache });

    return Effect.gen(function* () {
      yield* diff({ repositoryId: "123" });
      yield* diff({ repositoryId: "123", mode: "branch" });

      expect(fixture.accessed).toStrictEqual(["123"]);
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("fails with the GitHub failure when access is revoked", () => {
    const fixture = openFixture({ accessRevoked: true });

    return Effect.gen(function* () {
      const exit = yield* Effect.exit(diff({ repositoryId: "123" }));

      expect(exit).toStrictEqual(
        Exit.fail(
          new CodingRepositoryNotFoundError({
            repositoryId: "123",
            message: "Reintersect doesn't have access to this repository on GitHub.",
          }),
        ),
      );
      expect(fixture.commands.some((entry) => entry.includes("git diff"))).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });
});

describe("openRepository", () => {
  it.effect("returns the already-open repository without cloning again", () => {
    const fixture = openFixture();

    return Effect.gen(function* () {
      const opened: OpenedRepository = yield* openRepository({
        repositoryId: "123",
        branchName: "reintersect/fix-command-streaming",
      });

      expect(opened).toStrictEqual({
        repositoryId: "123",
        fullName: "acme/widget",
        defaultBranch: "main",
        branch: "reintersect/fix-command-streaming",
        workDir: "/reintersect/sandbox/repositories/acme-widget",
        alreadyOpen: true,
        cacheBypassed: false,
        cache: [],
      });
      expect(fixture.clones).toHaveLength(0);
      expect(fixture.accessed).toStrictEqual(["123"]);
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect(
    "starts a separate branch only when explicitly requested, without repeating setup",
    () => {
      const fixture = openFixture();

      return Effect.gen(function* () {
        const input = { repositoryId: "123", branchName: "reintersect/add-product-search" };
        const unchanged = yield* openRepository(input);
        expect(unchanged.branch).toBe(repositoryRow.branchName);

        const opened = yield* openRepository({ ...input, startNewBranch: true });
        expect(opened).toMatchObject({ branch: input.branchName, alreadyOpen: true });
        expect(opened.continued).toBeUndefined();
        expect(fixture.clones).toEqual([]);
        expect(fixture.prepared).toEqual([]);
        expect(fixture.scheduled).toEqual([]);
        expect(fixture.commands).toContain(
          "git remote set-url origin 'https://github.com/acme/widget.git' && git -c core.hooksPath=/dev/null checkout -b 'reintersect/add-product-search' --no-track 'refs/remotes/origin/main'",
        );
        expect(fixture.events).toEqual([
          {
            event: "agent_coding_branch_started",
            properties: {
              conversation_id: "conversation-1",
              repository_id: "123",
              previous_pull_request: false,
            },
          },
        ]);
      }).pipe(Effect.scoped, Effect.provide(fixture.layer));
    },
  );

  it.effect("rejects missing or conflicting new-branch choices before touching the sandbox", () => {
    const fixture = openFixture();

    return Effect.gen(function* () {
      for (const choice of [
        {},
        { branchName: "reintersect/add-product-search", continueBranch: "feature/search" },
        { branchName: "reintersect/add-product-search", pullRequest: "1940" },
      ]) {
        const failure = yield* openRepository({
          repositoryId: "123",
          startNewBranch: true,
          ...choice,
        }).pipe(Effect.flip);
        expect(failure).toMatchObject({ code: "BRANCH_REJECTED" });
      }

      expect(fixture.commands).toEqual([]);
      expect(fixture.accessed).toEqual([]);
      expect(fixture.events).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("schedules setup as a background task and reports it as running", () => {
    const fixture = openFixture({ initiallyOpen: false });

    return Effect.gen(function* () {
      const opened: OpenedRepository = yield* openRepository({
        repositoryId: "123",
        branchName: "reintersect/fix-command-streaming",
      });

      expect(opened.setup).toStrictEqual({
        taskId: "task-1",
        state: "running",
        durationMilliseconds: 0,
        steps: [],
        warnings: [],
      });
      expect(opened.cache).toStrictEqual([]);
      expect(fixture.prepared).toStrictEqual([]);
      expect(fixture.scheduled).toStrictEqual([
        {
          conversationId: "conversation-1",
          repositoryId: "123",
          taskId: "task-1",
          bypassCache: false,
          memberId: "member-1",
          orgId: "org-1",
          userId: "user-1",
        },
      ]);
      expect(fixture.tasks[0]).toMatchObject({
        state: "Running",
        continuationState: "AwaitingCompletion",
      });
      expect(fixture.events).toStrictEqual([
        {
          event: "agent_coding_repository_opened",
          properties: {
            conversation_id: "conversation-1",
            repository_id: "123",
            empty_repository: false,
            setup_async: true,
            setup_duration_ms: undefined,
            setup_warning_count: undefined,
          },
        },
      ]);
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("runs setup inline and completes the task when async is false", () => {
    const fixture = openFixture({ initiallyOpen: false });

    return Effect.gen(function* () {
      const opened: OpenedRepository = yield* openRepository({
        repositoryId: "123",
        branchName: "reintersect/fix-command-streaming",
        async: false,
      });

      expect(opened.setup).toMatchObject({ taskId: "task-1", state: "completed", steps: [] });
      expect(opened.cache).toStrictEqual([
        { cacheName: "build", state: "skipped", reason: "model_bypass" },
      ]);
      expect(fixture.prepared).toStrictEqual([false]);
      expect(fixture.scheduled).toStrictEqual([]);
      expect(fixture.tasks[0]).toMatchObject({
        state: "Completed",
        continuationState: "Disabled",
      });
      expect(fixture.events.map(({ event }) => event)).toStrictEqual([
        "agent_coding_repository_opened",
        "agent_task_completed",
      ]);
      expect(fixture.events.at(-1)?.properties).toMatchObject({
        conversation_id: "conversation-1",
        task_id: "task-1",
        kind: "repository_setup",
        outcome: "completed",
        repository_id: "123",
        async: false,
        $insert_id: "agent-task-task-1",
      });
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("initializes an empty repository instead of cloning and records an unborn base", () => {
    const fixture = openFixture({ initiallyOpen: false, cloneFails: "empty" });

    return Effect.gen(function* () {
      const opened: OpenedRepository = yield* openRepository({
        repositoryId: "123",
        branchName: "reintersect/scaffold-the-first-page",
      });

      expect(opened).toMatchObject({
        repositoryId: "123",
        defaultBranch: "main",
        branch: "main",
        workDir: "/reintersect/sandbox/repositories/acme-widget",
      });
      expect(opened.emptyRepository).toContain("no commits yet");
      expect(opened.emptyRepository).toContain("SubmitDraftPullRequest");
      expect(opened.emptyRepository).toContain("reintersect/scaffold-the-first-page");
      expect(fixture.clones).toHaveLength(1);
      expect(fixture.commands).toContain(
        "git init --quiet --initial-branch='main' '/reintersect/sandbox/repositories/acme-widget' && git -C '/reintersect/sandbox/repositories/acme-widget' remote add origin 'https://github.com/acme/widget.git'",
      );
      expect(fixture.commands.some((command) => command.includes(" checkout -b"))).toBe(false);
      expect(fixture.commands).not.toContain("git rev-parse HEAD");
      expect(yield* Ref.get(fixture.persisted)).toMatchObject({
        baseSha: null,
        branchName: "reintersect/scaffold-the-first-page",
        defaultBranch: "main",
      });
      expect(fixture.events[0]).toMatchObject({
        event: "agent_coding_repository_opened",
        properties: { empty_repository: true },
      });
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("keeps the clone failure when the repository already has branches", () => {
    const fixture = openFixture({ initiallyOpen: false, cloneFails: "populated" });

    return Effect.gen(function* () {
      const exit = yield* Effect.exit(
        openRepository({ repositoryId: "123", branchName: "reintersect/scaffold-the-first-page" }),
      );

      expect(exit).toStrictEqual(
        Exit.fail(
          new CodingEnvironmentUnavailableError({
            message: "The coding environment couldn't clone the repository.",
          }),
        ),
      );
      expect(fixture.commands.some((command) => command.includes("git init"))).toBe(false);
      expect(fixture.tasks).toStrictEqual([]);
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("reports the running setup task of an already-open repository", () => {
    const fixture = openFixture({ latestSetupTask: { id: "task-running", state: "Running" } });

    return Effect.gen(function* () {
      const opened: OpenedRepository = yield* openRepository({
        repositoryId: "123",
        branchName: "reintersect/fix-command-streaming",
      });

      expect(opened.alreadyOpen).toBe(true);
      expect(opened.setup).toStrictEqual({
        taskId: "task-running",
        state: "running",
        durationMilliseconds: 0,
        steps: [],
        warnings: [],
      });
      expect(fixture.clones).toStrictEqual([]);
      expect(fixture.scheduled).toStrictEqual([]);
      expect(fixture.tasks).toStrictEqual([]);
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("reruns setup without cloning after the previous setup task failed", () => {
    const fixture = openFixture({ latestSetupTask: { id: "task-failed", state: "Failed" } });

    return Effect.gen(function* () {
      const opened: OpenedRepository = yield* openRepository({
        repositoryId: "123",
        branchName: "reintersect/fix-command-streaming",
      });

      expect(opened.alreadyOpen).toBe(true);
      expect(opened.setup).toMatchObject({ taskId: "task-1", state: "running" });
      expect(fixture.clones).toStrictEqual([]);
      expect(fixture.scheduled).toHaveLength(1);
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("fails the task and the call when setup can't be scheduled", () => {
    const fixture = openFixture({ initiallyOpen: false, schedulingFails: true });

    return Effect.gen(function* () {
      const exit = yield* Effect.exit(
        openRepository({
          repositoryId: "123",
          branchName: "reintersect/fix-command-streaming",
        }),
      );

      expect(exit).toStrictEqual(
        Exit.fail(
          new CodingEnvironmentUnavailableError({
            message: "The repository was cloned but its setup couldn't be scheduled.",
            suggestedRecovery: "Call OpenRepository again.",
          }),
        ),
      );
      expect(fixture.tasks[0]).toMatchObject({
        state: "Failed",
        summary: "Repository setup couldn't be scheduled.",
      });
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });
});

describe("repository cache bypass", () => {
  it.effect("persists bypass on initial open and returns setup cache outcomes", () => {
    const fixture = openFixture({ initiallyOpen: false });

    return Effect.gen(function* () {
      const opened: OpenedRepository = yield* openRepository({
        repositoryId: "123",
        branchName: "reintersect/fix-command-streaming",
        bypassCache: true,
        async: false,
      });
      expect(opened.cacheBypassed).toBe(true);
      expect(opened.cache).toEqual([
        { cacheName: "build", state: "skipped", reason: "model_bypass" },
      ]);
      expect(fixture.prepared).toEqual([true]);
      expect((yield* Ref.get(fixture.persisted)).cacheBypassed).toBe(true);
      expect(fixture.events.map(({ event }) => event)).toEqual([
        "agent_coding_cache_bypass_changed",
        "agent_coding_repository_opened",
        "agent_task_completed",
      ]);
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect(
    "preserves omitted settings and changes explicit settings once after authorization",
    () => {
      const fixture = openFixture({ cacheBypassed: true });
      const input = { repositoryId: "123", branchName: "reintersect/fix-command-streaming" };

      return Effect.gen(function* () {
        const unchanged = yield* openRepository(input);
        expect(unchanged.cacheBypassed).toBe(true);
        expect(fixture.updates).toEqual([]);

        const enabled = yield* openRepository({ ...input, bypassCache: false });
        yield* openRepository({ ...input, bypassCache: false });
        expect(enabled.cacheBypassed).toBe(false);
        expect(fixture.updates).toEqual([false]);
        expect(fixture.events).toEqual([
          {
            event: "agent_coding_cache_bypass_changed",
            properties: {
              conversation_id: "conversation-1",
              repository_id: "123",
              cache_bypassed: false,
            },
          },
        ]);
        expect(fixture.clones).toEqual([]);
      }).pipe(Effect.scoped, Effect.provide(fixture.layer));
    },
  );

  it.effect("does not update a revoked repository", () => {
    const fixture = openFixture({ accessRevoked: true });

    return Effect.gen(function* () {
      const result = yield* Effect.exit(
        openRepository({
          repositoryId: "123",
          branchName: "reintersect/fix-command-streaming",
          bypassCache: true,
        }),
      );
      expect(Exit.isFailure(result)).toBe(true);
      expect(fixture.updates).toEqual([]);
      expect(fixture.events).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("keeps the committed bypass change when analytics fails", () => {
    const fixture = openFixture({ analyticsFails: true });

    return Effect.gen(function* () {
      const result = yield* openRepository({
        repositoryId: "123",
        branchName: "reintersect/fix-command-streaming",
        bypassCache: true,
      });
      expect(result.cacheBypassed).toBe(true);
      expect((yield* Ref.get(fixture.persisted)).cacheBypassed).toBe(true);
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("background saves read the persisted setting at execution time", () => {
    const fixture = openFixture();

    return Effect.gen(function* () {
      const workspace = yield* CodingWorkspace;
      yield* workspace.saveRepositoryCaches("123");
      yield* Ref.update(fixture.persisted, (row) => ({ ...row, cacheBypassed: true }));
      yield* workspace.saveRepositoryCaches("123");
      yield* Ref.update(fixture.persisted, (row) => ({ ...row, cacheBypassed: false }));
      yield* workspace.saveRepositoryCaches("123");
      expect(fixture.saves).toEqual(["123", "123"]);
    }).pipe(
      Effect.scoped,
      Effect.provide(CodingWorkspace.Default.pipe(Layer.provideMerge(fixture.layer))),
    );
  });
});

it.effect("clones without repeating the Git author configuration", () =>
  Effect.gen(function* () {
    const fixture = openFixture({ initiallyOpen: false });

    yield* openRepository({ repositoryId: "123", branchName: "reintersect/parallel" }).pipe(
      Effect.scoped,
      Effect.provide(fixture.layer),
    );
    expect(fixture.clones).toHaveLength(1);
    expect(fixture.commands.some((command) => command.includes("git config"))).toBe(false);
  }),
);

describe("sandbox bootstrap", () => {
  it.effect("boots the baked image and reads its manifest in one round trip", () => {
    const fixture = openFixture();

    return Effect.gen(function* () {
      yield* openRepository({
        repositoryId: "123",
        branchName: "reintersect/fix-command-streaming",
      });

      const probes = fixture.commands.filter((command) => command.includes(BOOT_SCRIPT_PATH));
      expect(probes).toHaveLength(1);
      expect(probes[0]).not.toContain("mkdir");
      expect(probes[0]).toContain("base64 -w0 '/etc/reintersect/image.json'");
      expect(fixture.commands.some((command) => command.includes("apt-get"))).toBe(false);
      expect(fixture.commands.some((command) => command.includes("git config"))).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("configures the global Git author once on a newly created sandbox", () => {
    const fixture = openFixture({ created: true });

    return Effect.gen(function* () {
      yield* openRepository({ repositoryId: "123", branchName: "reintersect/first" });
      const afterFirst = fixture.commands.filter((command) => command.startsWith("git config"));

      yield* openRepository({ repositoryId: "123", branchName: "reintersect/second" });
      const afterSecond = fixture.commands.filter((command) => command.startsWith("git config"));

      expect(afterFirst).toEqual([
        "git config --global user.name 'Reintersect Agent' && git config --global user.email '123+reintersect-dev[bot]@users.noreply.github.com'",
      ]);
      expect(afterSecond).toEqual(afterFirst);
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("refuses a sandbox that does not report the expected image", () => {
    const fixture = openFixture({ probe: "reintersect-boot image=unknown dbus=0" });

    return Effect.gen(function* () {
      const result = yield* openRepository({
        repositoryId: "123",
        branchName: "reintersect/fix-command-streaming",
      }).pipe(Effect.exit);

      expect(Exit.isFailure(result)).toBe(true);
      expect(JSON.stringify(result)).toContain(
        "The coding environment is not running the expected sandbox image.",
      );
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });
});

const summary = {
  repositoryId: "123",
  owner: "acme",
  name: "widget",
  fullName: "acme/widget",
  defaultBranch: "main",
  private: true,
};

interface ListingFixtureOptions {
  readonly failure?: CodingGithubUnavailableError;
  readonly cached?: ReadonlyArray<typeof summary>;
}

const listingFixture = ({ failure, cached }: ListingFixtureOptions = {}) => {
  const cacheReads: Array<string> = [];
  const layer = Layer.mergeAll(
    Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
    Layer.succeed(GithubCoding, {
      listRepositories: () =>
        failure === undefined ? Effect.succeed([summary]) : Effect.fail(failure),
      cachedRepositories: (orgId: string) =>
        Effect.sync(() => {
          cacheReads.push(orgId);

          return Option.fromNullable(cached);
        }),
    } as unknown as GithubCoding),
  );

  return { cacheReads, layer };
};

const githubUnavailable = new CodingGithubUnavailableError({
  operation: "list the repositories it can access",
  message: "GitHub couldn't list the repositories it can access.",
});

const githubNotConnected = new CodingGithubUnavailableError({
  operation: "look up this workspace's GitHub connection",
  code: "GITHUB_NOT_CONNECTED",
  message: "Connect GitHub to this workspace before working with repositories.",
});

describe("listRepositories", () => {
  it.effect("reports a fresh list without reading the cache", () => {
    const fixture = listingFixture();

    return Effect.gen(function* () {
      const listing = yield* listRepositories();

      expect(listing).toStrictEqual({ repositories: [summary], source: "github" });
      expect(fixture.cacheReads).toStrictEqual([]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("serves the cached list when GitHub is unreachable", () => {
    const fixture = listingFixture({ failure: githubUnavailable, cached: [summary] });

    return Effect.gen(function* () {
      const listing = yield* listRepositories();

      expect(listing).toStrictEqual({ repositories: [summary], source: "cache" });
      expect(fixture.cacheReads).toStrictEqual(["org-1"]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("keeps the GitHub failure when nothing is cached", () => {
    const fixture = listingFixture({ failure: githubUnavailable });

    return Effect.gen(function* () {
      const error = yield* listRepositories().pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingGithubUnavailableError",
        operation: "list the repositories it can access",
      });
      expect(fixture.cacheReads).toStrictEqual(["org-1"]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("never serves a cached list to a disconnected workspace", () => {
    const fixture = listingFixture({ failure: githubNotConnected, cached: [summary] });

    return Effect.gen(function* () {
      const error = yield* listRepositories().pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingGithubUnavailableError",
        code: "GITHUB_NOT_CONNECTED",
      });
      expect(fixture.cacheReads).toStrictEqual([]);
    }).pipe(Effect.provide(fixture.layer));
  });
});
