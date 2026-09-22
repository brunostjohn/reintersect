import type { MemberAgentConversationCodingSandbox } from "@reintersect/database";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  CurrentUser,
  VercelSandbox,
  VercelSandboxOperationFailedError,
} from "@reintersect/effect/services";
import { ConfigProvider, Effect, Layer } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { CodingWorkspaceSetup } from "#services/codingWorkspaceSetup";
import { GithubCoding } from "#services/githubCoding";
import { sandbox } from "./codingWorkspaceSandbox";

const IMAGE = "registry.example.com/reintersect-sandbox:staging-b5add12cec56";
const CONFIGURATION = ConfigProvider.fromMap(new Map([["CODING_SANDBOX_IMAGE", IMAGE]]));

const staleRow = {
  id: "sandbox-1",
  conversationId: "conversation-1",
  vercelSandboxName: "vercel-conversation-1",
  state: "Running",
  lifecycleRevision: 0,
  imageRef: "registry.example.com/reintersect-sandbox:staging-0000000000",
  leaseCommittedAt: new Date(0),
} as MemberAgentConversationCodingSandbox;

const sandboxFixture = () => {
  const providerCalls: Array<string> = [];
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      memberAgentConversationCodingSandbox: {
        findUnique: () => Effect.succeed(staleRow),
        upsert: () => Effect.succeed(staleRow),
      },
    } as unknown as PrismaService),
    Layer.succeed(VercelSandbox, {
      getSandboxWithoutResume: (name: string) =>
        Effect.succeed({
          stop: Effect.sync(() => {
            providerCalls.push(`stop:${name}`);
          }),
        }),
      deleteSandbox: (name: string) =>
        Effect.sync(() => {
          providerCalls.push(`delete:${name}`);
        }),
      createSandbox: () =>
        Effect.fail(
          new VercelSandboxOperationFailedError({
            message: "The Vercel sandbox operation failed",
            operation: "sandbox.create",
            resourceId: staleRow.vercelSandboxName,
          }),
        ),
    } as unknown as VercelSandbox),
    Layer.succeed(CodingConversationContext, { conversationId: "conversation-1" }),
    Layer.succeed(CurrentUser, { orgId: "workspace", memberId: "member", userId: "user" }),
    Layer.succeed(CodingSandboxRuntime, {
      stopSandbox: () => Effect.die("unused"),
      stopCommand: () => Effect.die("unused"),
      sendCommandInput: () => Effect.die("unused"),
      inspectCommand: () => Effect.die("unused"),
    }),
    Layer.succeed(CodingEnvironmentVariables, {} as CodingEnvironmentVariables),
    Layer.succeed(CodingWorkspaceSetup, {} as CodingWorkspaceSetup),
    Layer.succeed(GithubCoding, {} as unknown as GithubCoding),
  );

  return { layer, providerCalls };
};

describe("sandbox on a stale image", () => {
  it.scoped("leaves a background turn's sandbox in place and asks for a rebuild", () => {
    const fixture = sandboxFixture();

    return Effect.gen(function* () {
      const error = yield* sandbox({ touchTurn: false }).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingEnvironmentUnavailableError",
        message: "The sandbox image changed; the next turn rebuilds the environment.",
      });
      expect(fixture.providerCalls).toStrictEqual([]);
    }).pipe(Effect.provide(fixture.layer), Effect.withConfigProvider(CONFIGURATION));
  });

  it.scoped("replaces the previous sandbox when the turn owns the rebuild", () => {
    const fixture = sandboxFixture();

    return Effect.gen(function* () {
      const error = yield* sandbox().pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CodingEnvironmentUnavailableError" });
      expect(fixture.providerCalls).toStrictEqual([
        "stop:vercel-conversation-1",
        "delete:vercel-conversation-1",
      ]);
    }).pipe(Effect.provide(fixture.layer), Effect.withConfigProvider(CONFIGURATION));
  });
});
