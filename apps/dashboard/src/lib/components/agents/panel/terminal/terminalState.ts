import type {
  TerminalCloseReason,
  TerminalConnectionPhase,
  TerminalSandboxInput,
  TerminalView,
  WakePhase,
} from "./types.ts";

export const WAKE_FALLBACK_MS = 90_000;

export interface TerminalViewInput {
  readonly sandbox: TerminalSandboxInput;
  readonly connection: TerminalConnectionPhase;
  readonly closeReason: TerminalCloseReason | null;
  readonly exitCode: number | null;
  readonly wake: WakePhase;
  readonly noun: string;
}

const LOADING_VIEW: TerminalView = { tag: "loading", showTerminal: false };

const RECONNECT = { label: "Reconnect", kind: "reconnect" } as const;

const stoppedView = (wake: WakePhase, wakeFailedAt: number | null): TerminalView => {
  if (wake === "requesting" || wake === "waking") {
    return { tag: "waking", title: "Waking the sandbox…", showTerminal: false, working: true };
  }

  if (wake === "failed" || wakeFailedAt !== null) {
    return {
      tag: "wake_failed",
      title: "Sandbox is asleep",
      body: "Couldn't wake the sandbox.",
      action: { label: "Try again", kind: "wake" },
      showTerminal: false,
    };
  }

  return {
    tag: "stopped",
    title: "Sandbox is asleep",
    body: "Wake it to open a shell. Files and history are kept.",
    action: { label: "Wake sandbox", kind: "wake" },
    showTerminal: false,
  };
};

const retryingView: TerminalView = { tag: "retrying", showTerminal: true };

const connectingView: TerminalView = { tag: "connecting", showTerminal: true };

const disconnectedView: TerminalView = {
  tag: "disconnected",
  showTerminal: true,
  statusLine: "Couldn't reconnect.",
  action: RECONNECT,
};

const closedView = (reason: TerminalCloseReason | null, exitCode: number | null): TerminalView => {
  switch (reason) {
    case "exit":
      return {
        tag: "exited",
        showTerminal: true,
        statusLine: exitCode === null ? "Shell exited." : `Shell exited (code ${exitCode}).`,
        action: { label: "Restart shell", kind: "restart" },
      };
    case "session_changed":
      return {
        tag: "session_changed",
        showTerminal: true,
        statusLine: "The sandbox restarted, so this shell ended.",
        action: { label: "Open a new shell", kind: "reopen" },
      };
    case "lease_lost":
      return {
        tag: "lease_lost",
        showTerminal: true,
        statusLine: "The sandbox is going to sleep.",
        action: RECONNECT,
      };
    case "capacity":
      return {
        tag: "capacity",
        showTerminal: true,
        statusLine: "Too many terminals are open for this conversation.",
        action: RECONNECT,
      };
    case "tab_closed":
    case "superseded":
      return {
        tag: "closed_elsewhere",
        showTerminal: true,
        statusLine: "This shell was closed elsewhere.",
        action: RECONNECT,
      };
    case "sandbox_not_running":
      return retryingView;
    default:
      return disconnectedView;
  }
};

const runningView = (input: TerminalViewInput): TerminalView => {
  switch (input.connection) {
    case "connected":
      return { tag: "connected", showTerminal: true };
    case "retrying":
      return retryingView;
    case "exhausted":
      return disconnectedView;
    case "closed":
      return closedView(input.closeReason, input.exitCode);
    default:
      return connectingView;
  }
};

const noSandboxView = (noun: string): TerminalView => ({
  tag: "no_sandbox",
  title: "No sandbox yet",
  body: `The shell opens once the ${noun} has a sandbox for this conversation.`,
  showTerminal: false,
});

export const deriveTerminalView = (input: TerminalViewInput): TerminalView => {
  const { sandbox, noun } = input;

  if (sandbox.kind === "loading") return LOADING_VIEW;

  if (sandbox.kind === "none") return noSandboxView(noun);

  switch (sandbox.state) {
    case "Provisioning":
      if (sandbox.leaseCommittedAt === null) return noSandboxView(noun);

      return {
        tag: "provisioning",
        title: "Setting up the sandbox…",
        showTerminal: false,
        working: true,
      };
    case "Stopped":
      return stoppedView(input.wake, sandbox.wakeFailedAt);
    case "Stopping":
      return {
        tag: "stopping",
        title: "Sandbox is stopping…",
        body: "You can wake it again once it has stopped.",
        showTerminal: false,
        working: true,
      };
    case "Expired":
      return {
        tag: "expired",
        title: "Sandbox expired",
        body: `Ask the ${noun} for a new task and a fresh sandbox appears.`,
        showTerminal: false,
      };
    case "Running":
      return runningView(input);
  }
};
