import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  CurrentUser,
  VercelSandbox,
  type VercelSandboxInstance,
} from "@reintersect/effect/services";
import { Effect, Layer, Option } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import {
  AGENT_ATTACHMENTS_MOUNT_PATH,
  CodingWorkspaceAttachments,
} from "#services/codingWorkspaceAttachments";
import { CodingWorkspaceCache } from "#services/codingWorkspaceCache";
import { CodingWorkspaceSetup } from "#services/codingWorkspaceSetup";
import { GithubCoding } from "#services/githubCoding";
import { readFile } from "./codingWorkspaceFiles";
import { filePath, regularFileSize } from "./codingWorkspacePaths";

const PROBE_STDOUT = "runner=0\ncurrent=0\nrg=0\ngh=0\nhelper=0\n";
const MOUNTED_PATH = `${AGENT_ATTACHMENTS_MOUNT_PATH}/user-1/file-1-shot.png`;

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

interface FixtureOptions {
  readonly resolved?: string;
  readonly mounted?: boolean;
  readonly fileExitCode?: number;
}

const makeFixture = ({
  resolved = MOUNTED_PATH,
  mounted = true,
  fileExitCode = 0,
}: FixtureOptions = {}) => {
  const commands: Array<string> = [];
  const commandStdout = (command: string) => {
    if (command.startsWith("realpath")) return `${resolved}\n`;
    if (command.includes("runner=$?")) return PROBE_STDOUT;
    if (command.includes("stat -Lc")) return "2048";

    return "";
  };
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
    readFile: () => Effect.succeed("hello"),
    executeCommand: ({ command }: { readonly command: string }) => {
      commands.push(command);
      const stdout = commandStdout(command);

      return Effect.succeed({
        commandId: `command-${commands.length}`,
        exitCode: command.includes("stat -Lc") ? fileExitCode : 0,
        output: stdout,
        stderr: "",
        stdout,
      });
    },
  } as unknown as VercelSandboxInstance;
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      memberAgentConversationCodingSandbox: {
        upsert: () => Effect.succeed(sandboxRow),
        findUnique: () => Effect.succeed(sandboxRow),
        findUniqueOrThrow: () => Effect.succeed(sandboxRow),
      },
      memberAgentConversationCodingRepository: { findUnique: () => Effect.succeed(null) },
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
    Layer.succeed(GithubCoding, {
      sandboxCredential: () => Effect.succeed(Option.none()),
    } as unknown as GithubCoding),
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
    mounted
      ? Layer.succeed(CodingWorkspaceAttachments, {
          mount: () => Effect.void,
        } as unknown as CodingWorkspaceAttachments)
      : Layer.empty,
  );

  return { commands, layer };
};

describe("general sandbox file paths", () => {
  it.effect("accepts an absolute attachment path with an unrelated repository id", () => {
    const fixture = makeFixture();
    return Effect.gen(function* () {
      const located = yield* filePath({ path: MOUNTED_PATH, repositoryId: "not-open" });
      expect(located.absolute).toBe(MOUNTED_PATH);
      expect(located.relative).toBe(MOUNTED_PATH);
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("resolves relative paths from the default workspace without GitHub", () => {
    const fixture = makeFixture({ mounted: false, resolved: "/vercel/sandbox/output.pdf" });
    return Effect.gen(function* () {
      const located = yield* filePath({ path: "output.pdf" });
      expect(located.absolute).toBe("/vercel/sandbox/output.pdf");
      expect(located.relative).toBe("output.pdf");
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("resolves public aliases and permits non-repository absolute paths", () => {
    const fixture = makeFixture({ resolved: "/tmp/output.pdf" });
    return Effect.gen(function* () {
      const absolute = yield* filePath({ path: "/tmp/work/../output.pdf" });
      const alias = yield* filePath({ path: "/reintersect/sandbox/output.pdf" });
      expect(absolute.absolute).toBe("/tmp/output.pdf");
      expect(alias.absolute).toBe("/vercel/sandbox/output.pdf");
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("names an unopened repository id and points relative paths back at the sandbox", () => {
    const fixture = makeFixture();
    return Effect.gen(function* () {
      const error = yield* filePath({ path: "output.pdf", repositoryId: "sandbox" }).pipe(
        Effect.flip,
      );
      expect(error).toMatchObject({
        _tag: "CodingRepositoryNotOpenError",
        repositoryId: "sandbox",
        message: 'No open repository has the ID "sandbox".',
      });
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("rejects null characters before starting a sandbox", () => {
    const fixture = makeFixture();
    return Effect.gen(function* () {
      const error = yield* filePath({ path: "bad\0path" }).pipe(Effect.flip);
      expect(error).toMatchObject({ code: "INVALID_PATH" });
      expect(fixture.commands).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });
});

describe("sandbox file reads", () => {
  it.effect("reads a symlink to an accessible file outside a repository", () => {
    const fixture = makeFixture({ resolved: "/tmp/target.txt" });
    return Effect.gen(function* () {
      const result = yield* readFile({ path: "/tmp/link.txt" });
      expect(result.content).toBe("hello");
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  for (const [fileExitCode, code] of [
    [2, "PATH_NOT_FOUND"],
    [3, "UNSUPPORTED_MEDIA"],
    [4, "PERMISSION_DENIED"],
  ] as const) {
    it.effect(`returns ${code} before reading an inaccessible or non-regular file`, () => {
      const fixture = makeFixture({ fileExitCode });
      return Effect.gen(function* () {
        const located = yield* filePath({ path: "/tmp/input" });
        const error = yield* regularFileSize(located).pipe(Effect.flip);
        expect(error).toMatchObject({ code });
      }).pipe(Effect.scoped, Effect.provide(fixture.layer));
    });
  }
});
