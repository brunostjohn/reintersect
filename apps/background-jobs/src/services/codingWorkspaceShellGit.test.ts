import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { GithubCoding } from "#services/githubCoding";
import {
  HOOK_DISPATCHER,
  prepareShellGit,
  SHELL_GIT_HOOKS_DIR,
  shellGitEnvironment,
} from "./codingWorkspaceShellGit";

const BOT = {
  name: "Reintersect Agent",
  email: "515151+reintersect-dev[bot]@users.noreply.github.com",
};
const ADA = { name: "Ada Lovelace", email: "ada@example.com" };

const servicesLayer = Layer.mergeAll(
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
            user: { name: ADA.name, email: ADA.email, image: null },
            integrationConnections: [],
          },
        ]),
    },
  } as unknown as PrismaService),
  Layer.succeed(GithubCoding, {
    agentIdentity: () => Effect.succeed(BOT),
  } as unknown as GithubCoding),
  Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
  Layer.succeed(CodingConversationContext, { conversationId: "conversation-1" }),
);

const installingSandbox = (exitCode: number, commands: Array<string>) =>
  ({
    executeCommand: ({ command }: { readonly command: string }) =>
      Effect.sync(() => {
        commands.push(command);

        return { commandId: "command", exitCode, output: "", stderr: "", stdout: "" };
      }),
  }) as unknown as VercelSandboxInstance;

describe("shellGitEnvironment", () => {
  it("makes the member the author, the agent the committer, and points git at the chaining hooks", () => {
    expect(shellGitEnvironment({ author: ADA, committer: BOT })).toStrictEqual({
      GIT_AUTHOR_NAME: ADA.name,
      GIT_AUTHOR_EMAIL: ADA.email,
      GIT_COMMITTER_NAME: BOT.name,
      GIT_COMMITTER_EMAIL: BOT.email,
      REINTERSECT_GIT_TRAILER: `Co-authored-by: ${BOT.name} <${BOT.email}>`,
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "core.hooksPath",
      GIT_CONFIG_VALUE_0: SHELL_GIT_HOOKS_DIR,
    });
  });
});

describe("HOOK_DISPATCHER", () => {
  it("adds the agent trailer only when the message lacks it", () => {
    expect(HOOK_DISPATCHER).toContain('grep -qxF "$REINTERSECT_GIT_TRAILER" "$1"');
    expect(HOOK_DISPATCHER).toContain(
      'git interpret-trailers --in-place --trailer "$REINTERSECT_GIT_TRAILER" "$1"',
    );
  });

  it("chains to the repository's own hooks, including a husky hooksPath, without looping", () => {
    expect(HOOK_DISPATCHER).toContain("git config --local --get core.hooksPath");
    expect(HOOK_DISPATCHER).toContain('dir="$(git rev-parse --git-common-dir)/hooks"');
    expect(HOOK_DISPATCHER).toContain('[ "$dir" != "$(dirname "$0")" ]');
    expect(HOOK_DISPATCHER).toContain('exec "$dir/$hook" "$@"');
  });
});

describe("prepareShellGit", () => {
  it.effect("installs the hooks and returns the turn's attribution environment", () => {
    const commands: Array<string> = [];

    return Effect.gen(function* () {
      const environment = yield* prepareShellGit(installingSandbox(0, commands));

      expect(environment).toMatchObject({
        GIT_AUTHOR_NAME: ADA.name,
        GIT_COMMITTER_EMAIL: BOT.email,
        GIT_CONFIG_VALUE_0: SHELL_GIT_HOOKS_DIR,
      });
      expect(commands[0]).toContain("prepare-commit-msg");
      expect(commands[0]).toContain("pre-commit");
      expect(commands[0]).toContain("ln -sfn .dispatch");
    }).pipe(Effect.provide(servicesLayer));
  });

  it.effect("leaves shell git untouched when the hooks can't be installed", () =>
    Effect.gen(function* () {
      expect(yield* prepareShellGit(installingSandbox(1, []))).toStrictEqual({});
    }).pipe(Effect.provide(servicesLayer)),
  );
});
