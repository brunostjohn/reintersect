import type { VercelPtyStartFrame } from "@reintersect/effect/services";
import { HttpClient } from "@effect/platform";
import { terminalTmuxSession } from "@reintersect/effect/codingTerminal";
import { interactiveHealthUrl } from "@reintersect/effect/services";
import { Duration, Effect, Schedule } from "effect";

const HEALTH_CHECK_TIMEOUT = Duration.seconds(15);
const SHELL_ENVIRONMENT = [
  "TERM=xterm-256color",
  "COLORTERM=truecolor",
  "LANG=C.UTF-8",
  "REINTERSECT=1",
  "REINTERSECT_SANDBOX=1",
];

interface TerminalStartFrameOptions {
  readonly tabId: string;
  readonly cwd: string;
  readonly cols: number;
  readonly rows: number;
}

export const terminalStartFrame = ({ tabId, cwd, cols, rows }: TerminalStartFrameOptions) =>
  ({
    type: "start",
    command: "tmux",
    args: [
      "new-session",
      "-A",
      "-s",
      terminalTmuxSession(tabId),
      ";",
      "set",
      "-g",
      "status",
      "off",
      ";",
      "set",
      "-g",
      "mouse",
      "on",
    ],
    env: SHELL_ENVIRONMENT,
    cwd,
    cols,
    rows,
  }) satisfies VercelPtyStartFrame;

export const awaitInteractiveHealth = Effect.fn("terminal.upstream.health")(function* (
  interactiveUrl: string,
) {
  const http = yield* HttpClient.HttpClient;

  yield* http
    .pipe(HttpClient.filterStatusOk)
    .get(interactiveHealthUrl(interactiveUrl))
    .pipe(
      Effect.retry(
        Schedule.exponential("200 millis").pipe(
          Schedule.jittered,
          Schedule.intersect(Schedule.recurs(8)),
        ),
      ),
      Effect.timeout(HEALTH_CHECK_TIMEOUT),
    );
});
