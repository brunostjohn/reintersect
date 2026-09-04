import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  CurrentUser,
  VercelSandbox,
  type VercelSandboxInstance,
} from "@reintersect/effect/services";
import { Effect, Exit, Layer, Ref } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingRepositoryNotFoundError } from "#ai/tools/coding/errors";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { CodingWorkspaceCache } from "#services/codingWorkspaceCache";
import { CodingWorkspaceSetup } from "#services/codingWorkspaceSetup";
import { GithubCoding } from "#services/githubCoding";
import { diff, openRepository } from "./codingWorkspaceRepositories";
import { CodingRepositoryAccessCache } from "./codingWorkspaceTypes";

const PROBE_STDOUT = "runner=0\ncurrent=0\nrg=0\n";

const sandboxRow = {
  id: "sandbox-row",
  conversationId: "conversation-1",
  vercelSandboxName: "vercel-sandbox-1",
  state: "Running",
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
};

interface FixtureOptions {
  readonly accessCache?: Ref.Ref<ReadonlyMap<string, ReadonlySet<string>>>;
  readonly accessRevoked?: boolean;
}

const openFixture = (options: FixtureOptions = {}) => {
  const accessed: Array<string> = [];
  const commands: Array<string> = [];
  const clones: Array<string> = [];
  const sandbox = {
    id: "vercel-sandbox-1",
    start: Effect.void,
    commitLease: Effect.void,
    extendTimeout: () => Effect.void,
    writeFile: () => Effect.void,
    writeFiles: () => Effect.void,
    gitClone: ({ url }: { readonly url: string }) =>
      Effect.sync(() => {
        clones.push(url);

        return { commandId: "clone", exitCode: 0, output: "", stderr: "", stdout: "" };
      }),
    executeCommand: ({ command }: { readonly command: string }) => {
      commands.push(command);
      const stdout = command.includes("runner=$?") ? PROBE_STDOUT : "";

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
  } as unknown as GithubCoding;
  const accessCacheLayer =
    options.accessCache === undefined
      ? Layer.empty
      : Layer.succeed(CodingRepositoryAccessCache, options.accessCache);
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      memberAgentConversationCodingSandbox: {
        upsert: () => Effect.succeed(sandboxRow),
        findUnique: () => Effect.succeed(sandboxRow),
        findUniqueOrThrow: () => Effect.succeed(sandboxRow),
      },
      memberAgentConversationCodingRepository: {
        findUnique: () => Effect.succeed(repositoryRow),
      },
    } as unknown as PrismaService),
    Layer.succeed(VercelSandbox, {
      createSandbox: () => Effect.succeed(sandbox),
    } as unknown as VercelSandbox),
    Layer.succeed(CodingEnvironmentVariables, {
      personalAvailable: () => Effect.succeed(true),
    } as unknown as CodingEnvironmentVariables),
    Layer.succeed(CodingWorkspaceSetup, {} as unknown as CodingWorkspaceSetup),
    Layer.succeed(CodingWorkspaceCache, {
      networkPolicy: "allow-all",
    } as unknown as CodingWorkspaceCache),
    Layer.succeed(GithubCoding, github),
    accessCacheLayer,
    CodingSandboxRuntime.Unavailable,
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

  return { accessed, clones, commands, layer };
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
      });
      expect(fixture.clones).toHaveLength(0);
      expect(fixture.accessed).toStrictEqual(["123"]);
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });
});
