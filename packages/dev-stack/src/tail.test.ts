import type { ActiveStackRuntime, StackRuntime } from "#types";
import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { afterEach, beforeEach, vi } from "vitest";
import { createStackLease } from "#identity";
import { attachStack, tailStack } from "#tail";

const mocks = vi.hoisted(() => ({
  attachTmuxSession: vi.fn(),
  captureTmuxPane: vi.fn(),
  readCommand: vi.fn(),
  requireLease: vi.fn(),
  runCommand: vi.fn(),
  switchTmuxClient: vi.fn(),
  verifyTmuxSession: vi.fn(),
}));

vi.mock("#compose", () => ({ requireLease: mocks.requireLease }));
vi.mock("#process", () => ({ readCommand: mocks.readCommand, runCommand: mocks.runCommand }));
vi.mock("#tmux", () => ({
  attachTmuxSession: mocks.attachTmuxSession,
  captureTmuxPane: mocks.captureTmuxPane,
  switchTmuxClient: mocks.switchTmuxClient,
}));
vi.mock("#tmux-inspection", () => ({
  ensureTmuxAvailable: () => Effect.void,
  verifyTmuxSession: mocks.verifyTmuxSession,
}));

const lifecycle: Extract<ActiveStackRuntime, { readonly _tag: "TmuxRunning" }> = {
  _tag: "TmuxRunning",
  cwd: "/tmp/rei-tail-test",
  ownershipToken: "owner",
  paneId: "%1",
  pid: 123,
  profiles: [],
  sessionId: "$1",
  sessionName: "rei-tail-test",
  tokenPath: "/tmp/rei-tail-token",
  windowName: "dev",
};

const bareLease = createStackLease({
  createdAt: 1,
  ownerPid: 123,
  slot: 1,
  worktreePath: lifecycle.cwd,
});

const lease = { ...bareLease, lifecycle };

const runtime = (stateDirectory: string, tmux?: string): StackRuntime => ({
  cwd: lifecycle.cwd,
  environment: { TMUX: tmux },
  pid: 456,
  stateDirectory,
});

const watcherLog = (stateDirectory: string) => `${stateDirectory}/watcher-${lease.slug}.log`;

const spyOnConsole = () => vi.spyOn(console, "log").mockImplementation(() => undefined);

beforeEach(() => {
  mocks.attachTmuxSession.mockReset().mockReturnValue(Effect.void);
  mocks.captureTmuxPane.mockReset().mockReturnValue(Effect.succeed("captured output"));
  mocks.requireLease.mockReset().mockReturnValue(Effect.succeed(lease));
  mocks.readCommand.mockReset().mockReturnValue(Effect.succeed("one\ntwo"));
  mocks.runCommand.mockReset().mockReturnValue(Effect.void);
  mocks.switchTmuxClient.mockReset().mockReturnValue(Effect.void);
  mocks.verifyTmuxSession.mockReset().mockReturnValue(Effect.succeed(true));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("watcher tail", () => {
  it.effect("prints the entire watcher log", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;

      const stateDirectory = yield* fileSystem.makeTempDirectoryScoped();
      yield* fileSystem.writeFileString(watcherLog(stateDirectory), "one\ntwo\n");
      const logged = spyOnConsole();

      yield* tailStack(runtime(stateDirectory), { all: true, follow: false, lines: 500 });

      expect(logged).toHaveBeenCalledWith("one\ntwo\n");
      expect(mocks.captureTmuxPane).not.toHaveBeenCalled();
      expect(mocks.attachTmuxSession).not.toHaveBeenCalled();
    }).pipe(Effect.scoped, Effect.provide(BunContext.layer)),
  );

  it.effect("prints only the requested trailing lines by default", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;

      const stateDirectory = yield* fileSystem.makeTempDirectoryScoped();
      yield* fileSystem.writeFileString(watcherLog(stateDirectory), "large log");
      mocks.readCommand.mockReturnValue(Effect.succeed("recent output"));
      const logged = spyOnConsole();

      yield* tailStack(runtime(stateDirectory), { all: false, follow: false, lines: 500 });

      expect(mocks.readCommand).toHaveBeenCalledWith({
        command: "tail",
        args: ["-n", "500", watcherLog(stateDirectory)],
        cwd: lifecycle.cwd,
      });
      expect(logged).toHaveBeenCalledWith("recent output");
    }).pipe(Effect.scoped, Effect.provide(BunContext.layer)),
  );

  it.effect("prints the log after the tmux session is gone", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;

      mocks.requireLease.mockReturnValue(Effect.succeed(bareLease));
      const stateDirectory = yield* fileSystem.makeTempDirectoryScoped();
      yield* fileSystem.writeFileString(watcherLog(stateDirectory), "exited watcher output\n");
      const logged = spyOnConsole();

      yield* tailStack(runtime(stateDirectory), { all: true, follow: false, lines: 500 });

      expect(logged).toHaveBeenCalledWith("exited watcher output\n");
    }).pipe(Effect.scoped, Effect.provide(BunContext.layer)),
  );

  it.effect("falls back to capture-pane when no log exists for a live session", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;

      const stateDirectory = yield* fileSystem.makeTempDirectoryScoped();
      const logged = spyOnConsole();

      yield* tailStack(runtime(stateDirectory), { all: false, follow: false, lines: 500 });

      expect(mocks.captureTmuxPane).toHaveBeenCalledOnce();
      expect(logged).toHaveBeenCalledWith("captured output");
    }).pipe(Effect.scoped, Effect.provide(BunContext.layer)),
  );

  it.effect("fails when neither a log nor a tmux session exists", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;

      mocks.requireLease.mockReturnValue(Effect.succeed(bareLease));
      const stateDirectory = yield* fileSystem.makeTempDirectoryScoped();

      const exit = yield* tailStack(runtime(stateDirectory), {
        all: false,
        follow: false,
        lines: 500,
      }).pipe(Effect.exit);

      expect(exit._tag).toBe("Failure");
      expect(mocks.captureTmuxPane).not.toHaveBeenCalled();
    }).pipe(Effect.scoped, Effect.provide(BunContext.layer)),
  );

  it.effect("follows the log with tail -f semantics", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;

      const stateDirectory = yield* fileSystem.makeTempDirectoryScoped();
      yield* fileSystem.writeFileString(watcherLog(stateDirectory), "streaming\n");

      yield* tailStack(runtime(stateDirectory), { all: true, follow: true, lines: 500 });

      expect(mocks.runCommand).toHaveBeenCalledOnce();
      expect(mocks.runCommand.mock.calls[0]?.[0]).toMatchObject({
        command: "tail",
        args: ["-n", "+1", "-f", watcherLog(stateDirectory)],
      });
    }).pipe(Effect.scoped, Effect.provide(BunContext.layer)),
  );
});

describe("stack attach", () => {
  it.effect("attaches outside tmux", () =>
    Effect.gen(function* () {
      yield* attachStack(runtime("/tmp/rei-tail-state"));

      expect(mocks.attachTmuxSession).toHaveBeenCalledOnce();
      expect(mocks.switchTmuxClient).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("switches the active client inside tmux", () =>
    Effect.gen(function* () {
      yield* attachStack(runtime("/tmp/rei-tail-state", "/tmp/tmux,1,0"));

      expect(mocks.switchTmuxClient).toHaveBeenCalledOnce();
      expect(mocks.attachTmuxSession).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
