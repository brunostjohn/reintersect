import type { ActiveStackRuntime, StackRuntime } from "#types";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { beforeEach, vi } from "vitest";
import { createStackLease } from "#identity";
import {
  attachTmuxSession,
  captureTmuxPane,
  createTmuxSession,
  startTmuxPane,
  switchTmuxClient,
} from "#tmux";
import {
  inspectTmuxPane,
  recoverClaimedTmuxSession,
  tmuxSessionExists,
  verifyTmuxSession,
} from "#tmux-inspection";

const processMocks = vi.hoisted(() => ({
  commandExitCode: vi.fn(),
  readCommand: vi.fn(),
  runCommand: vi.fn(),
}));

vi.mock("#process", () => processMocks);

const runtime: StackRuntime = {
  cwd: "/tmp/rei-tmux-test",
  environment: {},
  pid: 10,
  stateDirectory: "/tmp/rei-tmux-state",
};

const lease = createStackLease({
  createdAt: 1,
  ownerPid: 10,
  slot: 2,
  worktreePath: runtime.cwd,
});

const lifecycle: Extract<ActiveStackRuntime, { readonly _tag: "TmuxExited" }> = {
  _tag: "TmuxExited",
  exitCode: 0,
  ownershipToken: "owner-token",
  paneId: "%9",
  profiles: ["landing"],
  sessionId: "$7",
  sessionName: lease.projectName,
  windowName: "dev",
};

beforeEach(() => {
  processMocks.commandExitCode.mockReset().mockReturnValue(Effect.succeed(0));
  processMocks.readCommand.mockReset();
  processMocks.runCommand.mockReset().mockReturnValue(Effect.void);
});

describe("tmux adapter", () => {
  it.effect("creates a retained worktree-owned pane without shell interpolation", () =>
    Effect.gen(function* () {
      processMocks.readCommand.mockReturnValue(Effect.succeed("$7|%9"));
      const launchRuntime = {
        ...runtime,
        environment: { PORTLESS_STATE_DIR: "/tmp/portless-state" },
      };

      const created = yield* createTmuxSession({
        lease,
        ownershipToken: "owner-token",
        runtime: launchRuntime,
      });

      expect(created.sessionId).toBe("$7");
      expect(created.paneId).toBe("%9");
      const createOptions = processMocks.readCommand.mock.calls[0]?.[0];
      expect(createOptions.args).toContain("REINTERSECT_STACK_OWNERSHIP_TOKEN=owner-token");
      expect(createOptions.args).toContain(`REINTERSECT_STACK_WORKTREE=${runtime.cwd}`);
      expect(createOptions.args).toContain("NODE_EXTRA_CA_CERTS=/tmp/portless-state/ca.pem");
      expect(createOptions.args.slice(-2)).toStrictEqual(["/bin/sleep", "86400"]);
      expect(processMocks.runCommand.mock.calls[0]?.[0].args).toStrictEqual([
        "set-option",
        "-w",
        "-t",
        "%9",
        "remain-on-exit",
        "on",
      ]);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("verifies both the ownership token and canonical worktree", () =>
    Effect.gen(function* () {
      processMocks.readCommand
        .mockReturnValueOnce(Effect.succeed("REINTERSECT_STACK_OWNERSHIP_TOKEN=owner-token"))
        .mockReturnValueOnce(Effect.succeed(`REINTERSECT_STACK_WORKTREE=${runtime.cwd}`))
        .mockReturnValueOnce(
          Effect.succeed(
            `${lifecycle.sessionId}|${lifecycle.sessionName}|${lifecycle.windowName}|${lifecycle.paneId}`,
          ),
        );
      expect(yield* verifyTmuxSession({ lease, lifecycle, runtime })).toBe(true);

      processMocks.readCommand
        .mockReturnValueOnce(Effect.succeed("REINTERSECT_STACK_OWNERSHIP_TOKEN=other"))
        .mockReturnValueOnce(Effect.succeed(`REINTERSECT_STACK_WORKTREE=${runtime.cwd}`))
        .mockReturnValueOnce(
          Effect.succeed(
            `${lifecycle.sessionId}|${lifecycle.sessionName}|${lifecycle.windowName}|${lifecycle.paneId}`,
          ),
        );
      expect(yield* verifyTmuxSession({ lease, lifecycle, runtime })).toBe(false);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("uses exact session and pane targets for lifecycle commands", () =>
    Effect.gen(function* () {
      const paneRuntime = {
        ...runtime,
        environment: { PORTLESS_STATE_DIR: "/tmp/portless-state" },
      };

      yield* startTmuxPane({
        lease,
        lifecycle,
        profiles: ["landing"],
        runtime: paneRuntime,
      });
      yield* attachTmuxSession({ lifecycle, runtime });
      yield* switchTmuxClient({ lifecycle, runtime });
      processMocks.readCommand.mockReturnValue(Effect.succeed("recent output"));
      expect(yield* captureTmuxPane({ lifecycle, runtime })).toBe("recent output");

      expect(processMocks.runCommand.mock.calls[0]?.[0].args).toStrictEqual([
        "respawn-pane",
        "-k",
        "-c",
        runtime.cwd,
        "-t",
        lifecycle.paneId,
        "/usr/bin/env",
        "-C",
        runtime.cwd,
        "NODE_EXTRA_CA_CERTS=/tmp/portless-state/ca.pem",
        "pnpm",
        "stack",
        "dev",
        "--profile",
        "landing",
      ]);
      expect(processMocks.runCommand.mock.calls[1]?.[0].args).toStrictEqual([
        "pipe-pane",
        "-t",
        lifecycle.paneId,
        `exec cat > '${runtime.stateDirectory}/watcher-${lease.slug}.log'`,
      ]);
      expect(processMocks.runCommand.mock.calls[2]?.[0].args).toStrictEqual([
        "attach-session",
        "-t",
        lifecycle.sessionId,
      ]);
      expect(processMocks.runCommand.mock.calls[3]?.[0].args).toStrictEqual([
        "switch-client",
        "-t",
        lifecycle.sessionId,
      ]);
      expect(processMocks.readCommand.mock.calls[0]?.[0].args).toStrictEqual([
        "capture-pane",
        "-p",
        "-S",
        "-200",
        "-t",
        lifecycle.paneId,
      ]);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("single-quotes the watcher log pipe target against shell interpolation", () =>
    Effect.gen(function* () {
      const quotedRuntime = { ...runtime, stateDirectory: "/tmp/it's-state" };

      yield* startTmuxPane({ lease, lifecycle, profiles: [], runtime: quotedRuntime });

      expect(processMocks.runCommand.mock.calls[1]?.[0].args).toStrictEqual([
        "pipe-pane",
        "-t",
        lifecycle.paneId,
        `exec cat > '/tmp/it'\\''s-state/watcher-${lease.slug}.log'`,
      ]);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("distinguishes a missing session from tmux command failures", () =>
    Effect.gen(function* () {
      processMocks.commandExitCode.mockReturnValueOnce(Effect.succeed(1));
      expect(yield* tmuxSessionExists(runtime, lifecycle.sessionId)).toBe(false);
      processMocks.commandExitCode.mockReturnValueOnce(Effect.succeed(2));
      const exit = yield* tmuxSessionExists(runtime, lifecycle.sessionId).pipe(Effect.exit);
      expect(exit._tag).toBe("Failure");
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("reports retained pane death and its safe exit status", () =>
    Effect.gen(function* () {
      processMocks.readCommand.mockReturnValue(Effect.succeed("1|137|pnpm"));
      expect(yield* inspectTmuxPane(runtime, lifecycle)).toStrictEqual({
        command: "pnpm",
        dead: true,
        exitCode: 137,
      });
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("rejects malformed retained pane exit status", () =>
    Effect.gen(function* () {
      processMocks.readCommand.mockReturnValue(Effect.succeed("1|not-a-status|pnpm"));
      const exit = yield* inspectTmuxPane(runtime, lifecycle).pipe(Effect.exit);
      expect(exit._tag).toBe("Failure");
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("recovers an exact owned session left after a crashed claim", () =>
    Effect.gen(function* () {
      const claim = {
        _tag: "TmuxClaimed" as const,
        ownerPid: 999_999_999,
        ownershipToken: lifecycle.ownershipToken,
        profiles: lifecycle.profiles,
        sessionName: lifecycle.sessionName,
        windowName: lifecycle.windowName,
      };
      processMocks.readCommand
        .mockReturnValueOnce(
          Effect.succeed(
            `${lifecycle.sessionId}|${lifecycle.sessionName}|${lifecycle.windowName}|${lifecycle.paneId}`,
          ),
        )
        .mockReturnValueOnce(
          Effect.succeed(`REINTERSECT_STACK_OWNERSHIP_TOKEN=${lifecycle.ownershipToken}`),
        )
        .mockReturnValueOnce(Effect.succeed(`REINTERSECT_STACK_WORKTREE=${runtime.cwd}`));

      expect(yield* recoverClaimedTmuxSession({ claim, lease, runtime })).toStrictEqual({
        _tag: "TmuxStarting",
        ownershipToken: lifecycle.ownershipToken,
        paneId: lifecycle.paneId,
        profiles: lifecycle.profiles,
        sessionId: lifecycle.sessionId,
        sessionName: lifecycle.sessionName,
        windowName: lifecycle.windowName,
      });
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
