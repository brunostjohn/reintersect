import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { CodingActionableError } from "#ai/tools/coding/errors";
import {
  discoverPreviewPorts,
  LISTENING_PORTS_COMMAND,
  parseListeningPorts,
} from "./codingPreviewDiscovery";

const SOCKET_STAT_OUTPUT = `LISTEN 0      511          127.0.0.1:20000      0.0.0.0:*
LISTEN 0      4096              [::]:3000            [::]:*
LISTEN 0      128                  0.0.0.0:22           0.0.0.0:*
LISTEN 0      4096             127.0.0.1:3199       0.0.0.0:*
LISTEN 0      511          127.0.0.1:20000      0.0.0.0:*
`;

const stubWrapper = (stdout: string, calls: Array<string>) =>
  ({
    executeCommand: ({ command }: { command: string }) =>
      Effect.sync(() => {
        calls.push(command);

        return { exitCode: 0, stdout, stderr: "", output: stdout };
      }),
  }) as unknown as VercelSandboxInstance;

describe("preview port discovery", () => {
  it("parses socket statistics rows including IPv6 and wildcard addresses", () => {
    expect(parseListeningPorts(SOCKET_STAT_OUTPUT)).toStrictEqual([20_000, 3000, 22, 3199, 20_000]);
  });

  it.effect("keeps publishable ports, dedupes them ascending, and caps the list at eight", () =>
    Effect.gen(function* () {
      const calls: Array<string> = [];
      const many = Array.from({ length: 10 }, (_, index) => 4000 + index)
        .map((port) => `LISTEN 0 511 127.0.0.1:${port} 0.0.0.0:*`)
        .join("\n");
      const ports = yield* discoverPreviewPorts(
        stubWrapper(`${SOCKET_STAT_OUTPUT}${many}\n`, calls),
      );

      expect(calls).toStrictEqual([LISTENING_PORTS_COMMAND]);
      expect(ports).toStrictEqual([3000, 4000, 4001, 4002, 4003, 4004, 4005, 4006]);
    }),
  );

  it.effect("asks the agent to wait when nothing publishable is listening", () =>
    Effect.gen(function* () {
      const failure = yield* discoverPreviewPorts(
        stubWrapper("LISTEN 0 128 0.0.0.0:22 0.0.0.0:*\n", []),
      ).pipe(Effect.flip);

      expect(failure).toBeInstanceOf(CodingActionableError);
      expect(failure).toMatchObject({
        code: "PREVIEW_UNAVAILABLE",
        message: "No app is listening on a publishable port yet.",
        suggestedRecovery:
          "Wait for the server to print its listen line, then call StartPreview again (optionally with ports).",
      });
    }),
  );
});
