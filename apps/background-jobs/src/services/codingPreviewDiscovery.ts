import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { PREVIEW_RESERVED_PORTS } from "@reintersect/effect/previewUrls";
import { Array, Effect, Option, Order, pipe } from "effect";
import { CodingActionableError } from "#ai/tools/coding/errors";

const LISTENING_PORT_LIMIT = 8;
const LOWEST_PUBLISHABLE_PORT = 1024;
const SOCKET_STAT_ROW = /^LISTEN\s+\S+\s+\S+\s+(\S+)/u;

export const LISTENING_PORTS_COMMAND = "ss -ltnH";

const listeningPort = (line: string) =>
  Option.fromNullable(SOCKET_STAT_ROW.exec(line.trim())).pipe(
    Option.map(([, address = ""]) =>
      Number.parseInt(address.slice(address.lastIndexOf(":") + 1), 10),
    ),
  );

export const parseListeningPorts = (stdout: string) =>
  pipe(stdout.split("\n"), Array.filterMap(listeningPort));

export const discoverPreviewPorts = Effect.fn("codingPreview.discoverPorts")(function* (
  wrapper: VercelSandboxInstance,
) {
  const listing = yield* wrapper.executeCommand({
    command: LISTENING_PORTS_COMMAND,
    timeoutMs: 10_000,
  });
  const ports = pipe(
    parseListeningPorts(listing.stdout),
    Array.filter(
      (port) => port >= LOWEST_PUBLISHABLE_PORT && !Array.contains(PREVIEW_RESERVED_PORTS, port),
    ),
    Array.dedupe,
    Array.sort(Order.number),
    Array.take(LISTENING_PORT_LIMIT),
  );

  if (ports.length === 0)
    return yield* new CodingActionableError({
      code: "PREVIEW_UNAVAILABLE",
      message: "No app is listening on a publishable port yet.",
      suggestedRecovery:
        "Wait for the server to print its listen line, then call StartPreview again (optionally with ports).",
    });

  return ports;
});
