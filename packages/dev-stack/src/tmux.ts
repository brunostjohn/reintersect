import { Effect } from "effect";
import { createStackEnvironment } from "#environment";
import { readCommand, runCommand } from "#process";
import {
  type ActiveStackRuntime,
  type StackLease,
  type StackProfile,
  type StackRuntime,
  StackTmuxError,
} from "#types";
import { shellQuotedPipeCommand, watcherLogPath } from "#watcher-log";

type TmuxLifecycle = Extract<
  ActiveStackRuntime,
  { readonly _tag: "TmuxExited" | "TmuxRunning" | "TmuxStarting" }
>;

type TmuxOperation = StackTmuxError["operation"];

const tmuxFailure = (operation: TmuxOperation, target: string, message: string) =>
  new StackTmuxError({ message, operation, target });

const tmuxCommandError = (operation: TmuxOperation, target: string) =>
  Effect.mapError((error: { readonly message: string }) =>
    tmuxFailure(operation, target, error.message),
  );

interface CreateTmuxSessionOptions {
  readonly lease: StackLease;
  readonly ownershipToken: string;
  readonly runtime: StackRuntime;
}

const tmuxEnvironment = ({ runtime, lease, ownershipToken }: CreateTmuxSessionOptions) => {
  const nodeExtraCaCerts = createStackEnvironment(lease, runtime.environment).NODE_EXTRA_CA_CERTS;

  return [
    `REINTERSECT_STACK_OWNERSHIP_TOKEN=${ownershipToken}`,
    `REINTERSECT_STACK_STATE_DIRECTORY=${runtime.stateDirectory}`,
    `REINTERSECT_STACK_WORKTREE=${lease.worktreePath}`,
    ...(nodeExtraCaCerts === undefined ? [] : [`NODE_EXTRA_CA_CERTS=${nodeExtraCaCerts}`]),
    ...(runtime.environment.PWA_DEV ? [`PWA_DEV=${runtime.environment.PWA_DEV}`] : []),
  ];
};

export const createTmuxSession = Effect.fn("devStack.createTmuxSession")(function* ({
  lease,
  ownershipToken,
  runtime,
}: CreateTmuxSessionOptions) {
  const environmentArgs = tmuxEnvironment({ lease, ownershipToken, runtime }).flatMap((value) => [
    "-e",
    value,
  ]);
  const output = yield* readCommand({
    command: "tmux",
    args: [
      "new-session",
      "-d",
      "-P",
      "-F",
      "#{session_id}|#{pane_id}",
      "-s",
      lease.projectName,
      "-n",
      "dev",
      "-c",
      runtime.cwd,
      ...environmentArgs,
      "/bin/sleep",
      "86400",
    ],
    cwd: runtime.cwd,
  }).pipe(tmuxCommandError("create", lease.projectName));
  const [sessionId, paneId] = output.split("|");
  if (!(sessionId?.startsWith("$") && paneId?.startsWith("%"))) {
    return yield* tmuxFailure(
      "create",
      lease.projectName,
      `tmux returned an invalid session identity: ${output}`,
    );
  }

  yield* runCommand({
    command: "tmux",
    args: ["set-option", "-w", "-t", paneId, "remain-on-exit", "on"],
    cwd: runtime.cwd,
  }).pipe(
    tmuxCommandError("create", sessionId),
    Effect.tapError(() =>
      runCommand({
        command: "tmux",
        args: ["kill-session", "-t", sessionId],
        cwd: runtime.cwd,
      }),
    ),
  );

  return {
    _tag: "TmuxStarting" as const,
    ownershipToken,
    paneId,
    profiles: [],
    sessionId,
    sessionName: lease.projectName,
    windowName: "dev",
  };
});

interface StartTmuxPaneOptions {
  readonly lease: StackLease;
  readonly lifecycle: TmuxLifecycle;
  readonly profiles: ReadonlyArray<StackProfile>;
  readonly runtime: StackRuntime;
}

export const startTmuxPane = Effect.fn("devStack.startTmuxPane")(function* ({
  lease,
  lifecycle,
  profiles,
  runtime,
}: StartTmuxPaneOptions) {
  const nodeExtraCaCerts = createStackEnvironment(lease, runtime.environment).NODE_EXTRA_CA_CERTS;

  yield* runCommand({
    command: "tmux",
    args: [
      "respawn-pane",
      "-k",
      "-c",
      runtime.cwd,
      "-t",
      lifecycle.paneId,
      "/usr/bin/env",
      "-C",
      runtime.cwd,
      ...(nodeExtraCaCerts === undefined ? [] : [`NODE_EXTRA_CA_CERTS=${nodeExtraCaCerts}`]),
      "pnpm",
      "stack",
      "dev",
      ...profiles.flatMap((profile) => ["--profile", profile]),
    ],
    cwd: runtime.cwd,
  }).pipe(tmuxCommandError("respawn", lifecycle.sessionId));
  yield* runCommand({
    command: "tmux",
    args: [
      "pipe-pane",
      "-t",
      lifecycle.paneId,
      shellQuotedPipeCommand(watcherLogPath(runtime, lease)),
    ],
    cwd: runtime.cwd,
  }).pipe(tmuxCommandError("respawn", lifecycle.sessionId));
});

interface TmuxTargetOptions {
  readonly lifecycle: TmuxLifecycle;
  readonly runtime: StackRuntime;
}

export const attachTmuxSession = Effect.fn("devStack.attachTmuxSession")(
  ({ lifecycle, runtime }: TmuxTargetOptions) =>
    runCommand({
      command: "tmux",
      args: ["attach-session", "-t", lifecycle.sessionId],
      cwd: runtime.cwd,
    }).pipe(tmuxCommandError("attach", lifecycle.sessionId)),
);

export const switchTmuxClient = Effect.fn("devStack.switchTmuxClient")(
  ({ lifecycle, runtime }: TmuxTargetOptions) =>
    runCommand({
      command: "tmux",
      args: ["switch-client", "-t", lifecycle.sessionId],
      cwd: runtime.cwd,
    }).pipe(tmuxCommandError("switch", lifecycle.sessionId)),
);

export const captureTmuxPane = Effect.fn("devStack.captureTmuxPane")(
  ({ lifecycle, runtime }: TmuxTargetOptions) =>
    readCommand({
      command: "tmux",
      args: ["capture-pane", "-p", "-S", "-200", "-t", lifecycle.paneId],
      cwd: runtime.cwd,
    }).pipe(tmuxCommandError("capture", lifecycle.paneId)),
);

export const killTmuxSession = Effect.fn("devStack.killTmuxSession")(
  ({ lifecycle, runtime }: TmuxTargetOptions) =>
    runCommand({
      command: "tmux",
      args: ["kill-session", "-t", lifecycle.sessionId],
      cwd: runtime.cwd,
    }).pipe(tmuxCommandError("kill", lifecycle.sessionId)),
);
