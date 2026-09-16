import type { CommandOptions } from "#services/codingWorkspaceTypes";
import { describe, expect, it } from "@effect/vitest";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { CodingWorkspace } from "#services/codingWorkspace";
import { RunCodeLive } from "./commandHandlers";
import { CodingConversationContext } from "./context";

const REPOSITORY_WORK_DIR = "/reintersect/sandbox/repositories/acme-widget";

const workspaceLayer = (started: Array<CommandOptions>) =>
  Layer.mergeAll(
    Layer.succeed(CodingWorkspace, {
      startCommand: (options: CommandOptions) =>
        Effect.sync(() => {
          started.push(options);

          return { commandId: "command-1", command: options.command, status: "running" };
        }),
    } as unknown as CodingWorkspace),
    Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
    Layer.succeed(CodingConversationContext, { conversationId: "conversation-1" }),
  );

describe("RunCodeLive", () => {
  it.effect("forwards the requested working directory to the started command", () =>
    Effect.gen(function* () {
      const started: Array<CommandOptions> = [];

      yield* RunCodeLive({
        language: "typescript",
        code: "console.log(1);",
        cwd: REPOSITORY_WORK_DIR,
      }).pipe(Effect.scoped, Effect.provide(workspaceLayer(started)));

      expect(started[0]).toMatchObject({
        cwd: REPOSITORY_WORK_DIR,
        background: false,
        displayCommand: "Run typescript code",
      });
      expect(started[0]?.command).toContain("bun ");
    }),
  );

  it.effect("omits the working directory when the model does not choose one", () =>
    Effect.gen(function* () {
      const started: Array<CommandOptions> = [];

      yield* RunCodeLive({ language: "python", code: "print(1)" }).pipe(
        Effect.scoped,
        Effect.provide(workspaceLayer(started)),
      );

      expect(started[0]?.cwd).toBeUndefined();
    }),
  );
});
