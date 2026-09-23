import { Duration, Schema } from "effect";

export const TERMINAL_IDLE_LEASE_MS = 30 * 60 * 1000;
export const TERMINAL_LEASE_RENEW_INTERVAL = Duration.minutes(5);
export const TERMINAL_LEASE_REAUTHORIZE_MS = 60_000;
export const TERMINAL_CLIENT_KEEPALIVE_MS = 30_000;
export const TERMINAL_CLIENT_IDLE_MS = 90_000;
export const TERMINAL_START_TIMEOUT = Duration.seconds(10);
export const TERMINAL_MAX_TEXT_FRAME_BYTES = 4096;
export const TERMINAL_MAX_INPUT_FRAME_BYTES = 64 * 1024;

export const TERMINAL_CLOSE_CODES = {
  protocolError: 4000,
  sandboxNotRunning: 4001,
  sessionChanged: 4002,
  leaseLost: 4003,
  upstreamUnavailable: 4004,
  tabClosed: 4005,
  superseded: 4006,
  idle: 4007,
  capacity: 4008,
} as const;

export const TerminalDimensions = Schema.Struct({
  cols: Schema.Int.pipe(Schema.between(2, 500)),
  rows: Schema.Int.pipe(Schema.between(1, 300)),
});
export type TerminalDimensions = typeof TerminalDimensions.Type;

export const TerminalClientFrame = Schema.Union(
  Schema.Struct({ type: Schema.Literal("start"), ...TerminalDimensions.fields }),
  Schema.Struct({ type: Schema.Literal("resize"), ...TerminalDimensions.fields }),
  Schema.Struct({ type: Schema.Literal("ping") }),
);
export type TerminalClientFrame = typeof TerminalClientFrame.Type;

export const TerminalServerFrame = Schema.Union(
  Schema.Struct({ type: Schema.Literal("exit"), code: Schema.Int }),
  Schema.Struct({ type: Schema.Literal("pong") }),
);
export type TerminalServerFrame = typeof TerminalServerFrame.Type;

export const terminalTmuxSession = (tabId: string) => `rei-${tabId}`;

interface TerminalSocketPathOptions {
  readonly conversationId: string;
  readonly tabId: string;
}

export const terminalSocketPath = ({ conversationId, tabId }: TerminalSocketPathOptions) =>
  `/chat/${conversationId}/terminal/${tabId}`;

export const SandboxWakeState = Schema.Literal("Provisioning", "Running");
export type SandboxWakeState = typeof SandboxWakeState.Type;

export const SandboxWakeResponse = Schema.Struct({ state: SandboxWakeState });
export type SandboxWakeResponse = typeof SandboxWakeResponse.Type;
