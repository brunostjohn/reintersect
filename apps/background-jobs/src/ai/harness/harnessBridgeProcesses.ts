import type { HarnessKind } from "@reintersect/effect/ai/harness";
import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { HARNESS_BRIDGE_PORT } from "@reintersect/effect/previewUrls";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Duration, Effect, Option, Predicate, Record, Schedule, Schema } from "effect";
import { shellQuote } from "#services/codingWorkspaceHelpers";

const BRIDGE_PROCESS_PATTERNS = {
  claudeCode: "[.]harness-bootstrap/claude-code/[b]ridge[.]mjs",
  codex: "[.]harness-bootstrap/codex/[b]ridge[.]mjs",
} as const satisfies Record<HarnessKind, string>;

const BRIDGE_COMMAND_TIMEOUT = Duration.seconds(10);
const BRIDGE_PORT_CONNECT_TIMEOUT_SECONDS = 2;

const BRIDGE_PORT_POLL = Schedule.spaced(Duration.millis(250)).pipe(
  Schedule.jittered,
  Schedule.upTo(Duration.seconds(10)),
);

const ANY_BRIDGE_PATTERN = Record.values(BRIDGE_PROCESS_PATTERNS).join("|");

const REAP_STALE_BRIDGES_COMMAND = [
  "reaped=0",
  `for pid in $({ pgrep -f ${shellQuote(ANY_BRIDGE_PATTERN)}; lsof -t -iTCP:${HARNESS_BRIDGE_PORT} -sTCP:LISTEN; } 2>/dev/null | sort -un); do`,
  `  if [ "$(ps -o pgid= -p "$pid" | tr -d ' ')" = "$pid" ]; then`,
  `    victims=$(pgrep -g "$pid" | wc -l)`,
  `    kill -KILL -- "-$pid" 2>/dev/null && reaped=$((reaped + victims))`,
  "  else",
  `    victims=$(pgrep -P "$pid" | wc -l)`,
  `    pkill -KILL -P "$pid"`,
  `    kill -KILL "$pid" 2>/dev/null && reaped=$((reaped + victims + 1))`,
  "  fi",
  "done",
  `echo "$reaped"`,
].join("\n");

const BRIDGE_PORT_FREE_COMMAND = `! timeout ${BRIDGE_PORT_CONNECT_TIMEOUT_SECONDS} bash -c ${shellQuote(
  `exec 3<>/dev/tcp/127.0.0.1/${HARNESS_BRIDGE_PORT}`,
)} 2>/dev/null`;

export const bridgeAlive = (wrapper: VercelSandboxInstance, kind: HarnessKind) =>
  wrapper
    .executeCommand({
      command: `pgrep -f ${shellQuote(BRIDGE_PROCESS_PATTERNS[kind])}`,
      timeoutMs: Duration.toMillis(BRIDGE_COMMAND_TIMEOUT),
    })
    .pipe(
      Effect.map(({ exitCode }) => exitCode === 0),
      Effect.orElseSucceed(() => false),
      Effect.withSpan("harness.bridgeAlive", { attributes: { "harness.kind": kind } }),
    );

interface ReapStaleBridgesOptions {
  readonly conversationId: string;
  readonly wrapper: VercelSandboxInstance;
}

export const reapStaleBridges = Effect.fn("harness.reapStaleBridges")(
  function* ({ conversationId, wrapper }: ReapStaleBridgesOptions) {
    const killed = yield* wrapper
      .executeCommand({
        command: REAP_STALE_BRIDGES_COMMAND,
        sudo: true,
        timeoutMs: Duration.toMillis(BRIDGE_COMMAND_TIMEOUT),
      })
      .pipe(
        Effect.map(({ stdout }) =>
          Option.getOrElse(Schema.decodeUnknownOption(Schema.NumberFromString)(stdout), () => 0),
        ),
      );

    yield* Effect.annotateCurrentSpan("harness.bridges_killed", killed);
    yield* Effect.logInfo("Killed stale harness bridge processes before starting a new bridge", {
      conversationId,
      killed,
    }).pipe(Effect.when(() => killed > 0));

    yield* wrapper
      .executeCommand({
        command: BRIDGE_PORT_FREE_COMMAND,
        timeoutMs: Duration.toMillis(BRIDGE_COMMAND_TIMEOUT),
      })
      .pipe(
        Effect.filterOrFail(({ exitCode }) => exitCode === 0),
        Effect.retry({
          schedule: BRIDGE_PORT_POLL,
          while: Predicate.isTagged("NoSuchElementException"),
        }),
      );
  },
  (effect, { conversationId }) =>
    effect.pipe(
      logAndIgnoreFailure({
        label: "Failed to free the harness bridge port before starting a new bridge",
        context: { conversationId },
      }),
    ),
);
