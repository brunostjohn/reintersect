// i18n-ignore-file: fake sandbox terminal output for the playground and tests
import type { TerminalCloseReason, TerminalTransport, TerminalTransportOptions } from "./types.ts";

export type FakeTerminalOutcome =
  | { readonly kind: "echo" }
  | { readonly kind: "connecting" }
  | { readonly kind: "retrying" }
  | { readonly kind: "exhausted" }
  | { readonly kind: "exit"; readonly code: number }
  | { readonly kind: "closed"; readonly reason: TerminalCloseReason };

const PROMPT = "\x1b[32mrei@sandbox\x1b[0m:\x1b[34m~/repo\x1b[0m$ ";
const BANNER = `Connected to the conversation sandbox.\r\n\r\n${PROMPT}`;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const echoOf = (input: string) => {
  if (input === "\r") return `\r\n${PROMPT}`;
  if (input === "\x7f") return "\b \b";
  if (input === "\x03") return `^C\r\n${PROMPT}`;

  return input;
};

const connectEcho = (options: TerminalTransportOptions) => {
  options.onReady((frame) => {
    if (typeof frame === "string") return;

    options.onOutput(encoder.encode(echoOf(decoder.decode(frame))));
  });
  options.onOutput(encoder.encode(BANNER));
};

const playOutcome = (outcome: FakeTerminalOutcome, options: TerminalTransportOptions) => {
  if (outcome.kind === "connecting") return;

  connectEcho(options);

  switch (outcome.kind) {
    case "retrying":
      options.onRetrying();
      return;
    case "exhausted":
      options.onRetrying();
      options.onClosed({ kind: "exhausted" });
      return;
    case "exit":
      options.onOutput(encoder.encode("exit\r\n"));
      options.onExit(outcome.code);
      options.onClosed({ kind: "closed", reason: "exit" });
      return;
    case "closed":
      options.onClosed({ kind: "closed", reason: outcome.reason });
      return;
    default:
      return;
  }
};

export const createFakeTerminalTransport =
  (outcome: FakeTerminalOutcome): TerminalTransport =>
  (options) => {
    queueMicrotask(() => playOutcome(outcome, options));

    return { stop: () => undefined };
  };
