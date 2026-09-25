import type {
  TerminalCloseReason,
  TerminalConnectionPhase,
  TerminalSandboxInput,
  TerminalView,
  WakePhase,
} from "./types.ts";
import { m } from "@reintersect/copy/messages";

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

const RECONNECT = { label: m.common_actions_reconnect(), kind: "reconnect" } as const;

const stoppedView = (wake: WakePhase, wakeFailedAt: number | null): TerminalView => {
  if (wake === "requesting" || wake === "waking") {
    return {
      tag: "waking",
      title: m.agents_terminal_waking_title(),
      showTerminal: false,
      working: true,
    };
  }

  if (wake === "failed" || wakeFailedAt !== null) {
    return {
      tag: "wake_failed",
      title: m.agents_terminal_asleep_title(),
      body: m.agents_terminal_wake_failed_body(),
      action: { label: m.common_actions_try_again(), kind: "wake" },
      showTerminal: false,
    };
  }

  return {
    tag: "stopped",
    title: m.agents_terminal_asleep_title(),
    body: m.agents_terminal_asleep_body(),
    action: { label: m.agents_terminal_wake_action(), kind: "wake" },
    showTerminal: false,
  };
};

const retryingView: TerminalView = { tag: "retrying", showTerminal: true };

const connectingView: TerminalView = { tag: "connecting", showTerminal: true };

const disconnectedView: TerminalView = {
  tag: "disconnected",
  showTerminal: true,
  statusLine: m.agents_terminal_reconnect_failed(),
  action: RECONNECT,
};

const closedView = (reason: TerminalCloseReason | null, exitCode: number | null): TerminalView => {
  switch (reason) {
    case "exit":
      return {
        tag: "exited",
        showTerminal: true,
        statusLine:
          exitCode === null
            ? m.agents_terminal_shell_exited()
            : m.agents_terminal_shell_exited_with_code({ exitCode }),
        action: { label: m.agents_terminal_restart_shell(), kind: "restart" },
      };
    case "session_changed":
      return {
        tag: "session_changed",
        showTerminal: true,
        statusLine: m.agents_terminal_session_changed(),
        action: { label: m.agents_terminal_open_new_shell(), kind: "reopen" },
      };
    case "lease_lost":
      return {
        tag: "lease_lost",
        showTerminal: true,
        statusLine: m.agents_terminal_lease_lost(),
        action: RECONNECT,
      };
    case "capacity":
      return {
        tag: "capacity",
        showTerminal: true,
        statusLine: m.agents_terminal_capacity(),
        action: RECONNECT,
      };
    case "tab_closed":
    case "superseded":
      return {
        tag: "closed_elsewhere",
        showTerminal: true,
        statusLine: m.agents_terminal_closed_elsewhere(),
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
  title: m.agents_terminal_no_sandbox_title(),
  body: m.agents_terminal_no_sandbox_body({ noun }),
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
        title: m.agents_terminal_provisioning_title(),
        showTerminal: false,
        working: true,
      };
    case "Stopped":
      return stoppedView(input.wake, sandbox.wakeFailedAt);
    case "Stopping":
      return {
        tag: "stopping",
        title: m.agents_terminal_stopping_title(),
        body: m.agents_terminal_stopping_body(),
        showTerminal: false,
        working: true,
      };
    case "Expired":
      return {
        tag: "expired",
        title: m.agents_terminal_expired_title(),
        body: m.agents_terminal_expired_body({ noun }),
        showTerminal: false,
      };
    case "Running":
      return runningView(input);
  }
};
