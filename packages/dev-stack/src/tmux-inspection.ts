import { Effect } from "effect";
import { commandExitCode, readCommand } from "#process";
import {
  type ActiveStackRuntime,
  type StackLease,
  type StackRuntime,
  StackTmuxError,
} from "#types";

type TmuxLifecycle = Extract<
  ActiveStackRuntime,
  { readonly _tag: "TmuxExited" | "TmuxRunning" | "TmuxStarting" }
>;

type TmuxClaim = Extract<ActiveStackRuntime, { readonly _tag: "TmuxClaimed" }>;

const tmuxFailure = (target: string, message: string) =>
  new StackTmuxError({ message, operation: "inspect", target });

const tmuxCommandError = (target: string) =>
  Effect.mapError((error: { readonly message: string }) => tmuxFailure(target, error.message));

const targetExists = Effect.fn("devStack.tmuxTargetExists")(
  (runtime: StackRuntime, target: string) =>
    commandExitCode({
      command: "tmux",
      args: ["has-session", "-t", target],
      cwd: runtime.cwd,
    }).pipe(
      Effect.flatMap((exitCode) => {
        if (exitCode === 0) return Effect.succeed(true);
        if (exitCode === 1) return Effect.succeed(false);
        return tmuxFailure(target, `tmux has-session exited with status ${exitCode}`);
      }),
      tmuxCommandError(target),
    ),
);

const readSessionEnvironment = Effect.fn("devStack.readTmuxSessionEnvironment")(
  (runtime: StackRuntime, sessionId: string) =>
    Effect.all({
      ownershipToken: readCommand({
        command: "tmux",
        args: ["show-environment", "-t", sessionId, "REINTERSECT_STACK_OWNERSHIP_TOKEN"],
        cwd: runtime.cwd,
      }),
      worktreePath: readCommand({
        command: "tmux",
        args: ["show-environment", "-t", sessionId, "REINTERSECT_STACK_WORKTREE"],
        cwd: runtime.cwd,
      }),
    }).pipe(tmuxCommandError(sessionId)),
);

const sessionEnvironmentMatches = (
  lease: StackLease,
  ownershipToken: string,
  environment: { readonly ownershipToken: string; readonly worktreePath: string },
) =>
  environment.ownershipToken === `REINTERSECT_STACK_OWNERSHIP_TOKEN=${ownershipToken}` &&
  environment.worktreePath === `REINTERSECT_STACK_WORKTREE=${lease.worktreePath}`;

export const ensureTmuxAvailable = Effect.fn("devStack.ensureTmuxAvailable")(
  (runtime: StackRuntime) =>
    commandExitCode({ command: "tmux", args: ["-V"], cwd: runtime.cwd }).pipe(
      Effect.flatMap((exitCode) =>
        exitCode === 0
          ? Effect.void
          : tmuxFailure("tmux", `tmux -V exited with status ${exitCode}`),
      ),
      tmuxCommandError("tmux"),
    ),
);

export const tmuxSessionExists = Effect.fn("devStack.tmuxSessionExists")(
  (runtime: StackRuntime, sessionId: string) => targetExists(runtime, sessionId),
);

interface VerifyTmuxSessionOptions {
  readonly lease: StackLease;
  readonly lifecycle: TmuxLifecycle;
  readonly runtime: StackRuntime;
}

export const verifyTmuxSession = Effect.fn("devStack.verifyTmuxSession")(function* ({
  lease,
  lifecycle,
  runtime,
}: VerifyTmuxSessionOptions) {
  const exists = yield* tmuxSessionExists(runtime, lifecycle.sessionId);
  if (!exists) return false;

  const [environment, identity] = yield* Effect.all([
    readSessionEnvironment(runtime, lifecycle.sessionId),
    readCommand({
      command: "tmux",
      args: [
        "display-message",
        "-p",
        "-t",
        lifecycle.paneId,
        "#{session_id}\t#{session_name}\t#{window_name}\t#{pane_id}",
      ],
      cwd: runtime.cwd,
    }),
  ]).pipe(tmuxCommandError(lifecycle.sessionId));

  return (
    sessionEnvironmentMatches(lease, lifecycle.ownershipToken, environment) &&
    identity ===
      `${lifecycle.sessionId}\t${lifecycle.sessionName}\t${lifecycle.windowName}\t${lifecycle.paneId}`
  );
});

export const inspectTmuxPane = Effect.fn("devStack.inspectTmuxPane")(
  (runtime: StackRuntime, lifecycle: TmuxLifecycle) =>
    readCommand({
      command: "tmux",
      args: [
        "display-message",
        "-p",
        "-t",
        lifecycle.paneId,
        "#{pane_dead}\t#{pane_dead_status}\t#{pane_current_command}",
      ],
      cwd: runtime.cwd,
    }).pipe(
      tmuxCommandError(lifecycle.paneId),
      Effect.flatMap((output) => {
        const [dead, exitCode, command] = output.split("\t");
        if ((dead !== "0" && dead !== "1") || command === undefined) {
          return tmuxFailure(lifecycle.paneId, `tmux returned invalid pane state: ${output}`);
        }
        const parsedExitCode = exitCode ? Number(exitCode) : undefined;
        if (parsedExitCode !== undefined && !Number.isInteger(parsedExitCode)) {
          return tmuxFailure(lifecycle.paneId, `tmux returned invalid pane state: ${output}`);
        }
        return Effect.succeed({
          command,
          dead: dead === "1",
          exitCode: parsedExitCode,
        });
      }),
    ),
);

interface RecoverClaimedSessionOptions {
  readonly claim: TmuxClaim;
  readonly lease: StackLease;
  readonly runtime: StackRuntime;
}

export const recoverClaimedTmuxSession = Effect.fn("devStack.recoverClaimedTmuxSession")(
  function* ({ claim, lease, runtime }: RecoverClaimedSessionOptions) {
    const exactName = `=${claim.sessionName}`;
    const exists = yield* targetExists(runtime, exactName);
    if (!exists) return undefined;

    const identity = yield* readCommand({
      command: "tmux",
      args: [
        "display-message",
        "-p",
        "-t",
        exactName,
        "#{session_id}\t#{session_name}\t#{window_name}\t#{pane_id}",
      ],
      cwd: runtime.cwd,
    }).pipe(tmuxCommandError(claim.sessionName));
    const [sessionId, sessionName, windowName, paneId] = identity.split("\t");
    if (!(sessionId?.startsWith("$") && paneId?.startsWith("%"))) {
      return yield* tmuxFailure(claim.sessionName, `tmux returned invalid identity: ${identity}`);
    }

    const environment = yield* readSessionEnvironment(runtime, sessionId);
    if (
      sessionName !== claim.sessionName ||
      windowName !== claim.windowName ||
      !sessionEnvironmentMatches(lease, claim.ownershipToken, environment)
    ) {
      return yield* tmuxFailure(claim.sessionName, "Claimed tmux session failed ownership checks");
    }

    return {
      _tag: "TmuxStarting" as const,
      ownershipToken: claim.ownershipToken,
      paneId,
      profiles: claim.profiles,
      sessionId,
      sessionName,
      windowName,
    };
  },
);
