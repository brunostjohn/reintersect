import type { AgentCodingSandboxState } from "@reintersect/database/zero";
import type { TerminalDimensions } from "@reintersect/effect/codingTerminal";
import { Schema } from "effect";

export interface TerminalTabRow {
  readonly id: string;
  readonly title: string;
  readonly conversationId?: string;
}

export const TerminalCloseReasonSchema = Schema.Literal(
  "sandbox_not_running",
  "session_changed",
  "lease_lost",
  "upstream_unavailable",
  "tab_closed",
  "superseded",
  "idle",
  "capacity",
  "protocol",
  "exit",
  "transient",
);

export type TerminalCloseReason = typeof TerminalCloseReasonSchema.Type;

export type TerminalConnectionPhase =
  | "idle"
  | "connecting"
  | "connected"
  | "retrying"
  | "exhausted"
  | "closed";

export type TerminalConnectionOutcome =
  | { readonly kind: "closed"; readonly reason: TerminalCloseReason }
  | { readonly kind: "exhausted" };

export type TerminalFrameWriter = (frame: Uint8Array | string) => void;

export interface TerminalTarget {
  readonly conversationId: string;
  readonly tabId: string;
}

export interface TerminalTransportOptions extends TerminalTarget {
  readonly dimensions: () => TerminalDimensions;
  readonly onReady: (write: TerminalFrameWriter) => void;
  readonly onOutput: (bytes: Uint8Array) => void;
  readonly onExit: (code: number) => void;
  readonly onRetrying: () => void;
  readonly onClosed: (outcome: TerminalConnectionOutcome) => void;
}

export interface TerminalTransportHandle {
  readonly stop: () => void;
}

export type TerminalTransport = (options: TerminalTransportOptions) => TerminalTransportHandle;

export interface TerminalSessionOptions {
  readonly tabId: string;
  readonly conversationId: () => string | undefined;
  readonly sandboxState: () => AgentCodingSandboxState | undefined;
}

export type WakePhase = "idle" | "requesting" | "waking" | "failed";

export type TerminalSandboxInput =
  | { readonly kind: "loading" }
  | { readonly kind: "none" }
  | {
      readonly kind: "row";
      readonly state: AgentCodingSandboxState;
      readonly wakeFailedAt: number | null;
      readonly leaseCommittedAt: number | null;
    };

export type TerminalViewTag =
  | "loading"
  | "no_sandbox"
  | "provisioning"
  | "stopped"
  | "wake_failed"
  | "waking"
  | "stopping"
  | "expired"
  | "connecting"
  | "connected"
  | "retrying"
  | "disconnected"
  | "exited"
  | "session_changed"
  | "lease_lost"
  | "closed_elsewhere"
  | "capacity";

export type TerminalViewActionKind = "wake" | "reconnect" | "restart" | "reopen";

export interface TerminalViewAction {
  readonly label: string;
  readonly kind: TerminalViewActionKind;
}

export interface TerminalView {
  readonly tag: TerminalViewTag;
  readonly title?: string;
  readonly body?: string;
  readonly action?: TerminalViewAction;
  readonly showTerminal: boolean;
  readonly statusLine?: string;
  readonly working?: boolean;
}

export interface TerminalSurfaceOptions {
  readonly node: HTMLElement;
  readonly onKey: (event: KeyboardEvent) => boolean;
  readonly onData: (data: string) => void;
  readonly onBinary: (data: string) => void;
  readonly onResize: () => void;
  readonly onMeasured: () => void;
}

export interface TerminalSleepTimerOptions {
  readonly delayMs: number;
  readonly onSleep: () => void;
  readonly onWake: () => void;
}

export interface TerminalKeyTarget {
  readonly stickyCtrl: boolean;
  readonly applicationCursorKeys: boolean;
  readonly input: (sequence: string) => void;
  readonly toggleStickyCtrl: () => void;
  readonly paste: () => void;
}
