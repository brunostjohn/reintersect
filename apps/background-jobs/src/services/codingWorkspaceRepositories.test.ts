import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  CurrentUser,
  VercelSandbox,
  type VercelSandboxInstance,
} from "@reintersect/effect/services";
import { Deferred, Effect, Exit, Layer, Option, Ref } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingRepositoryNotFoundError } from "#ai/tools/coding/errors";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { CodingWorkspaceCache } from "#services/codingWorkspaceCache";
import { CodingWorkspaceSetup } from "#services/codingWorkspaceSetup";
import { GithubCoding } from "#services/githubCoding";
import { CodingWorkspace } from "./codingWorkspace";
import { diff, openRepository } from "./codingWorkspaceRepositories";
import { CodingRepositoryAccessCache } from "./codingWorkspaceTypes";

const PROBE_STDOUT = "runner=0\ncurrent=0\nrg=0\ngh=0\nhelper=0\n";

const sandboxRow = {
  id: "sandbox-row",
  conversationId: "conversation-1",
  vercelSandboxName: "vercel-sandbox-1",
  state: "Running",
  runtimeSessionId: "vercel-session-1",
  lifecycleRevision: 1,
  leaseCommittedAt: new Date(0),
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
  localPath: "/vercel/sandbox/repositories/acme-widget",
  defaultBranch: "main",
  baseSha: "base-sha",
  branchName: "reintersect/fix-command-streaming",
  cacheBypassed: false,
};

interface FixtureOptions {
  readonly accessCache?: Ref.Ref<ReadonlyMap<string, ReadonlySet<string>>>;
  readonly accessRevoked?: boolean;
  readonly cacheBypassed?: boolean;
  readonly analyticsFails?: boolean;
  readonly initiallyOpen?: boolean;
  readonly beforeClone?: Effect.Effect<void>;
  readonly beforeIdentity?: Effect.Effect<void>;
  readonly probe?: string;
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
  const exists = Ref.unsafeMake(options.initiallyOpen ?? true);
  const persisted = Ref.unsafeMake({
    ...repositoryRow,
    cacheBypassed: options.cacheBypassed ?? false,
  });
  const sandbox = {
    id: "vercel-sandbox-1",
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
    gitClone: ({ url }: { readonly url: string }) =>
      (options.beforeClone ?? Effect.void).pipe(
        Effect.zipRight(
          Effect.sync(() => {
            clones.push(url);

            return { commandId: "clone", exitCode: 0, output: "", stderr: "", stdout: "" };
          }),
        ),
      ),
    executeCommand: ({ command }: { readonly command: string }) => {
      commands.push(command);
      const stdout = command.includes("runner=$?") ? (options.probe ?? PROBE_STDOUT) : "";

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
    agentIdentity: () =>
      (options.beforeIdentity ?? Effect.void).pipe(
        Effect.as({
          name: "Reintersect Agent",
          email: "123+reintersect-dev[bot]@users.noreply.github.com",
        }),
      ),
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
  } as unknown as GithubCoding;
  const accessCacheLayer =
    options.accessCache === undefined
      ? Layer.empty
      : Layer.succeed(CodingRepositoryAccessCache, options.accessCache);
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
        upsert: () => Effect.succeed(sandboxRow),
        findFirst: () => Effect.succeed(sandboxRow),
        findUnique: () => Effect.succeed(sandboxRow),
        findUniqueOrThrow: () => Effect.succeed(sandboxRow),
      },
      memberAgentConversationCodingRepository: {
        findUnique: () =>
          Ref.get(exists).pipe(
            Effect.flatMap((open) => (open ? Ref.get(persisted) : Effect.succeed(null))),
          ),
        findMany: () => Effect.succeed([]),
        create: ({ data }: { readonly data: { readonly cacheBypassed: boolean } }) =>
          Ref.updateAndGet(persisted, (row) => ({ ...row, ...data })).pipe(
            Effect.tap(() => Ref.set(exists, true)),
          ),
        updateMany: ({ data }: { readonly data: { readonly cacheBypassed: boolean } }) =>
          Effect.gen(function* () {
            const current = yield* Ref.get(persisted);
            if (current.cacheBypassed === data.cacheBypassed) return { count: 0 };

            updates.push(data.cacheBypassed);
            yield* Ref.set(persisted, { ...current, ...data });
            return { count: 1 };
          }),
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
    Layer.succeed(GithubCoding, github),
    accessCacheLayer,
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

  return { accessed, clones, commands, events, updates, saves, prepared, persisted, layer };
};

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
      const opened = yield* openRepository({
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
});

describe("repository cache bypass", () => {
  it.effect("persists bypass on initial open and returns setup cache outcomes", () => {
    const fixture = openFixture({ initiallyOpen: false });

    return Effect.gen(function* () {
      const opened = yield* openRepository({
        repositoryId: "123",
        branchName: "reintersect/fix-command-streaming",
        bypassCache: true,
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

it.effect("resolves Git author identity while cloning", () =>
  Effect.gen(function* () {
    const clone = yield* Deferred.make<void>();
    const identity = yield* Deferred.make<void>();

    const fixture = openFixture({
      initiallyOpen: false,
      beforeClone: Deferred.succeed(clone, undefined).pipe(
        Effect.zipRight(Deferred.await(identity)),
      ),
      beforeIdentity: Deferred.succeed(identity, undefined).pipe(
        Effect.zipRight(Deferred.await(clone)),
      ),
    });

    yield* openRepository({ repositoryId: "123", branchName: "reintersect/parallel" }).pipe(
      Effect.scoped,
      Effect.provide(fixture.layer),
    );
    expect(fixture.clones).toHaveLength(1);
    expect(fixture.commands.some((command) => command.includes("git config user.name"))).toBe(true);
  }),
);

it.effect("publishes the runner hash only after both concurrent file writes finish", () =>
  Effect.gen(function* () {
    const runner = yield* Deferred.make<void>();
    const input = yield* Deferred.make<void>();
    const written = yield* Ref.make<ReadonlyArray<string>>([]);

    const fixture = openFixture({
      probe: "runner=0\ncurrent=1\nrg=0\ngh=0\nhelper=0\n",
      writeFile: (path) =>
        Effect.gen(function* () {
          if (path.endsWith("command-runner.mjs")) {
            yield* Deferred.succeed(runner, undefined);
            yield* Deferred.await(input);
          }
          if (path.endsWith("command-input.mjs")) {
            yield* Deferred.succeed(input, undefined);
            yield* Deferred.await(runner);
          }
          if (path.endsWith(".hash")) expect(yield* Ref.get(written)).toHaveLength(2);
          yield* Ref.update(written, (paths) => [...paths, path]);
        }),
    });

    yield* openRepository({ repositoryId: "123", branchName: "reintersect/parallel" }).pipe(
      Effect.scoped,
      Effect.provide(fixture.layer),
    );
    expect((yield* Ref.get(written)).at(-1)).toContain("command-runner.hash");
  }),
);

it.effect("does not publish a runner hash after an interrupted file write", () =>
  Effect.gen(function* () {
    const hashWritten = yield* Ref.make(false);
    const fixture = openFixture({
      probe: "runner=0\ncurrent=1\nrg=0\ngh=0\nhelper=0\n",
      writeFile: (path) => (path.endsWith(".hash") ? Ref.set(hashWritten, true) : Effect.interrupt),
    });

    const result = yield* openRepository({
      repositoryId: "123",
      branchName: "reintersect/parallel",
    }).pipe(Effect.scoped, Effect.provide(fixture.layer), Effect.exit);
    expect(Exit.isFailure(result)).toBe(true);
    expect(yield* Ref.get(hashWritten)).toBe(false);
  }),
);

describe("sandbox bootstrap", () => {
  it.effect("installs each missing system package on its own", () => {
    const fixture = openFixture({ probe: "runner=0\ncurrent=0\nrg=0\ngh=1\nhelper=0\n" });

    return Effect.gen(function* () {
      yield* openRepository({
        repositoryId: "123",
        branchName: "reintersect/fix-command-streaming",
      });

      const installs = fixture.commands.filter((command) => command.includes("apt-get install"));
      expect(installs).toHaveLength(1);
      expect(installs[0]).toContain("'gh'");
      expect(installs[0]).not.toContain("ripgrep");
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("issues one install command per missing package", () => {
    const fixture = openFixture({ probe: "runner=0\ncurrent=0\nrg=1\ngh=1\nhelper=0\n" });

    return Effect.gen(function* () {
      yield* openRepository({
        repositoryId: "123",
        branchName: "reintersect/fix-command-streaming",
      });

      const installs = fixture.commands.filter((command) => command.includes("apt-get install"));
      expect(installs).toHaveLength(2);
      expect(installs.some((command) => command.includes("'ripgrep'"))).toBe(true);
      expect(installs.some((command) => command.includes("'gh'"))).toBe(true);
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("probes for the GitHub CLI and its git credential helper", () => {
    const fixture = openFixture();

    return Effect.gen(function* () {
      yield* openRepository({
        repositoryId: "123",
        branchName: "reintersect/fix-command-streaming",
      });

      const probe = fixture.commands.find((command) => command.includes("runner=$?"));
      expect(probe).toContain("command -v gh");
      expect(probe).toContain("gh auth git-credential");
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });
});
