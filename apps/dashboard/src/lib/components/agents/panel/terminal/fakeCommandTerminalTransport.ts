// i18n-ignore-file: fake command output for the playground and tests
import type { CommandTerminalTransport, CommandTerminalTransportOptions } from "./types.ts";

export type FakeCommandTerminalOutcome =
  | { readonly kind: "output"; readonly output: string }
  | { readonly kind: "outputFailed"; readonly output: string }
  | { readonly kind: "missing" };

const PROMPT = ">>> ";

export const PYTHON_SESSION_OUTPUT = [
  "Python 3.12.4 (main, Jun  6 2024, 18:26:44) [GCC 12.2.0] on linux",
  'Type "help", "copyright", "credits" or "license" for more information.',
  `${PROMPT}import json`,
  `${PROMPT}print(json.dumps({"tests": 42, "failed": 0}, indent=2))`,
  "{",
  '  "tests": 42,',
  '  "failed": 0',
  "}",
  PROMPT,
].join("\r\n");

export const CREATE_APP_OUTPUT = [
  "\x1b[36m?\x1b[0m Project name: \x1b[2m›\x1b[0m widget",
  "\x1b[36m?\x1b[0m Select a framework: \x1b[2m›\x1b[0m Svelte",
  "\x1b[36m?\x1b[0m Add TypeScript? \x1b[2m›\x1b[0m Yes",
  "",
  "Scaffolding project in /reintersect/sandbox/repositories/acme-widget/widget...",
  "\x1b[32mDone.\x1b[0m Now run:",
  "",
  "  cd widget",
  "  pnpm install",
  "",
].join("\r\n");

const echoOf = (input: string) => {
  if (input === "\r") return `\r\n${PROMPT}`;
  if (input === "\x7f") return "\b \b";
  if (input === "\x03") return `\r\nKeyboardInterrupt\r\n${PROMPT}`;

  return input;
};

const play = (outcome: FakeCommandTerminalOutcome, options: CommandTerminalTransportOptions) => {
  switch (outcome.kind) {
    case "missing":
      options.onMissing();
      return;
    case "outputFailed":
      options.onOutput(outcome.output);
      options.onOutputFailed();
      return;
    default:
      options.onOutput(outcome.output);
  }
};

export const createFakeCommandTerminalTransport =
  (outcome: FakeCommandTerminalOutcome): CommandTerminalTransport =>
  (options) => {
    queueMicrotask(() => play(outcome, options));

    return {
      follow: () => undefined,
      write: (input) => options.onOutput(echoOf(input)),
      stop: () => undefined,
    };
  };
