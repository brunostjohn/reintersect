import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  CurrentUser,
  VercelSandbox,
  type VercelSandboxInstance,
} from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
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
import { attachmentPath } from "./codingWorkspaceFiles";

const PROBE_STDOUT = "runner=0\ncurrent=0\nrg=0\n";
const MOUNTED_PATH = `${AGENT_ATTACHMENTS_MOUNT_PATH}/user-1/file-1-shot.png`;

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

interface FixtureOptions {
  readonly resolved?: string;
  readonly mounted?: boolean;
}

const makeFixture = ({ resolved = MOUNTED_PATH, mounted = true }: FixtureOptions = {}) => {
  const commands: Array<string> = [];
  const commandStdout = (command: string) => {
    if (command.startsWith("realpath")) return `${resolved}\n`;
    if (command.includes("runner=$?")) return PROBE_STDOUT;

    return "";
  };
  const sandbox = {
    id: "vercel-sandbox-1",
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
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      memberAgentConversationCodingSandbox: {
        upsert: () => Effect.succeed(sandboxRow),
        findUnique: () => Effect.succeed(sandboxRow),
        findUniqueOrThrow: () => Effect.succeed(sandboxRow),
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
    Layer.succeed(GithubCoding, {} as unknown as GithubCoding),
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

describe("attachmentPath", () => {
  it.effect("resolves a mounted attachment to its path below the mount root", () => {
    const fixture = makeFixture();

    return Effect.gen(function* () {
      const located = yield* attachmentPath({ path: MOUNTED_PATH });

      expect(located.canonical).toBe(MOUNTED_PATH);
      expect(located.relative).toBe("user-1/file-1-shot.png");
      expect(fixture.commands).toContain(`realpath -m -- '${MOUNTED_PATH}'`);
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("rejects a path that resolves outside the mount", () => {
    const fixture = makeFixture({ resolved: "/etc/passwd" });

    return Effect.gen(function* () {
      const error = yield* attachmentPath({
        path: `${AGENT_ATTACHMENTS_MOUNT_PATH}/../../etc/passwd`,
      }).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingPathRejectedError",
        message: "The path resolves outside the mounted attachments.",
      });
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("rejects the mount root itself", () => {
    const fixture = makeFixture({ resolved: AGENT_ATTACHMENTS_MOUNT_PATH });

    return Effect.gen(function* () {
      const error = yield* attachmentPath({ path: AGENT_ATTACHMENTS_MOUNT_PATH }).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CodingPathRejectedError" });
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("explains that attachments need a coding environment when none is mounted", () => {
    const fixture = makeFixture({ mounted: false });

    return Effect.gen(function* () {
      const error = yield* attachmentPath({ path: MOUNTED_PATH }).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingActionableError",
        code: "PATH_NOT_FOUND",
        message: "Attached files are only available inside a coding environment.",
      });
      expect(fixture.commands).toHaveLength(0);
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });
});
