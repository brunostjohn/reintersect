import type { ActiveStackRuntime, StackRuntime } from "#types";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { beforeEach, vi } from "vitest";
import { createStackLease } from "#identity";
import { tailStack } from "#tail";

const mocks = vi.hoisted(() => ({
  attachTmuxSession: vi.fn(),
  switchTmuxClient: vi.fn(),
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

const lease = {
  ...createStackLease({
    createdAt: 1,
    ownerPid: 123,
    slot: 1,
    worktreePath: lifecycle.cwd,
  }),
  lifecycle,
};

vi.mock("#compose", () => ({ requireLease: () => Effect.succeed(lease) }));
vi.mock("#tmux", () => ({
  attachTmuxSession: mocks.attachTmuxSession,
  captureTmuxPane: () => Effect.die("unused"),
  switchTmuxClient: mocks.switchTmuxClient,
}));
vi.mock("#tmux-inspection", () => ({
  ensureTmuxAvailable: () => Effect.void,
  verifyTmuxSession: () => Effect.succeed(true),
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.attachTmuxSession.mockReturnValue(Effect.void);
  mocks.switchTmuxClient.mockReturnValue(Effect.void);
});

const runtime = (tmux: string | undefined): StackRuntime => ({
  cwd: lifecycle.cwd,
  environment: { TMUX: tmux },
  pid: 456,
  stateDirectory: "/tmp/rei-tail-state",
});

describe("watcher tail", () => {
  it.effect("attaches outside tmux", () =>
    Effect.gen(function* () {
      yield* tailStack(runtime(undefined), false);
      expect(mocks.attachTmuxSession).toHaveBeenCalledOnce();
      expect(mocks.switchTmuxClient).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("switches the active client inside tmux", () =>
    Effect.gen(function* () {
      yield* tailStack(runtime("/tmp/tmux,1,0"), false);
      expect(mocks.switchTmuxClient).toHaveBeenCalledOnce();
      expect(mocks.attachTmuxSession).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
