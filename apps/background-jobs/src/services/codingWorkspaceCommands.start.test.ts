import type { CodingRuntimeSchedulingService } from "#services/codingRuntimeScheduling";
import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  CurrentUser,
  VercelSandbox,
  type VercelSandboxInstance,
} from "@reintersect/effect/services";
import { Effect, Layer, Option } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import { CodingWorkspaceSetup } from "#services/codingWorkspaceSetup";
import { GithubCoding } from "#services/githubCoding";
import { startCommand } from "./codingWorkspaceCommands";

const PROBE_STDOUT = "runner=0\ncurrent=0\nrg=0\ngh=0\nhelper=0\n";
const SANDBOX_TOKEN = "ghs_sandbox";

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

const startFixture = () => {
  const scopes: Array<ReadonlyArray<string>> = [];
  const launches: Array<Record<string, string>> = [];
  const wrapper = {
    id: "vercel-sandbox-1",
    start: Effect.void,
    commitLease: Effect.void,
    extendTimeout: () => Effect.void,
    writeFile: () => Effect.void,
    executeCommand: () =>
      Effect.succeed({
        commandId: "probe",
        exitCode: 0,
        output: PROBE_STDOUT,
        stderr: "",
        stdout: PROBE_STDOUT,
      }),
    startCommand: ({ environment }: { readonly environment: Record<string, string> }) =>
      Effect.sync(() => {
        launches.push(environment);

        return { id: "vercel-command-1", transferToBackground: Effect.void };
      }),
  } as unknown as VercelSandboxInstance;
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      $transaction: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
      memberAgentConversationCodingSandbox: {
        upsert: () => Effect.succeed(sandboxRow),
        findUniqueOrThrow: () => Effect.succeed(sandboxRow),
      },
      memberAgentConversationCodingRepository: {
        findMany: () =>
          Effect.succeed([{ githubRepositoryId: "456" }, { githubRepositoryId: "123" }]),
      },
      memberAgentConversationCodingCommand: {
        create: ({ data }: { readonly data: Record<string, unknown> }) => Effect.succeed(data),
      },
      memberAgentConversationCodingCommandEnvironment: { create: () => Effect.void },
    } as unknown as PrismaService),
    Layer.succeed(VercelSandbox, {
      createSandbox: () => Effect.succeed(wrapper),
    } as unknown as VercelSandbox),
    Layer.succeed(CodingEnvironmentVariables, {
      personalAvailable: () => Effect.succeed(true),
      effective: () =>
        Effect.succeed({
          names: [],
          personalIncluded: false,
          sensitiveEnvironment: {},
          sensitiveValues: [],
          values: {},
        }),
      encryptCommandEnvironment: () => Effect.succeed("encrypted-environment"),
    } as unknown as CodingEnvironmentVariables),
    Layer.succeed(CodingWorkspaceSetup, {} as unknown as CodingWorkspaceSetup),
    Layer.succeed(GithubCoding, {
      sandboxCredential: ({ repositoryIds }: { readonly repositoryIds: ReadonlyArray<string> }) =>
        Effect.sync(() => {
          scopes.push(repositoryIds);

          return Option.some({ accessToken: SANDBOX_TOKEN, expiresAt: new Date(0) });
        }),
    } as unknown as GithubCoding),
    Layer.succeed(CodingRuntimeScheduling, {
      resumeCommandWatches: () => Effect.void,
      scheduleCommandWatch: () => Effect.void,
    } as unknown as CodingRuntimeSchedulingService),
    CodingSandboxRuntime.Unavailable,
    Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
    Layer.succeed(CodingConversationContext, { conversationId: "conversation-1" }),
  );

  return { launches, scopes, layer };
};

describe("startCommand", () => {
  it.effect("runs the command with a credential scoped to the open repositories", () => {
    const fixture = startFixture();

    return Effect.gen(function* () {
      const result = yield* startCommand({ command: "gh pr list", background: false });

      expect(result.status).toBe("running");
      expect(fixture.scopes).toStrictEqual([["123", "456"]]);

      const environment = fixture.launches[0] ?? {};
      expect(environment.GH_TOKEN).toBe(SANDBOX_TOKEN);
      expect(environment.GITHUB_TOKEN).toBe(SANDBOX_TOKEN);
      expect(
        JSON.parse(
          Buffer.from(environment.REINTERSECT_SENSITIVE_VALUES ?? "", "base64").toString("utf8"),
        ),
      ).toContain(SANDBOX_TOKEN);
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });
});
