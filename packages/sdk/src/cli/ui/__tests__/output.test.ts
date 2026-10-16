import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { captureConsole, testEnvironment, testPlatform } from "#cli/__tests__/fixtures";
import { CliOutput, CliOutputLive, outputFor, resolveOutputMode } from "#cli/ui/output";

const FINDINGS = {
  findings: [
    {
      severity: "error" as const,
      code: "block-not-registered",
      message: "GoNoGo is never added",
      file: "src/app.tsx",
      line: 12,
    },
  ],
};

const modeWith = (argv: ReadonlyArray<string>, stdoutIsTTY: boolean, ci: boolean) =>
  Effect.map(CliOutput, ({ mode }) => mode).pipe(
    Effect.provide(
      CliOutputLive.pipe(
        Layer.provide(Layer.merge(testPlatform({ argv, stdoutIsTTY }), testEnvironment({ ci }))),
      ),
    ),
  );

describe("CliOutput", () => {
  it.effect("renders with Ink only on an interactive terminal outside CI", () =>
    Effect.gen(function* () {
      expect(yield* modeWith(["node", "reintersect", "deploy"], true, false)).toBe("ink");
      expect(yield* modeWith(["node", "reintersect", "deploy"], false, false)).toBe("plain");
      expect(yield* modeWith(["node", "reintersect", "deploy"], true, true)).toBe("plain");
      expect(yield* modeWith(["node", "reintersect", "deploy", "--json"], true, false)).toBe(
        "json",
      );
    }),
  );

  it("prefers JSON over everything", () => {
    expect(resolveOutputMode({ json: true, interactive: true })).toBe("json");
    expect(resolveOutputMode({ json: false, interactive: false })).toBe("plain");
  });

  it.effect("prints findings as plain lines with a summary", () => {
    const lines: Array<string> = [];

    return outputFor("plain")
      .findings(FINDINGS)
      .pipe(
        captureConsole(lines),
        Effect.tap(() =>
          Effect.sync(() =>
            expect(lines).toStrictEqual([
              "error   src/app.tsx:12  GoNoGo is never added (block-not-registered)",
              "1 error, 0 warnings, 0 notes.",
            ]),
          ),
        ),
      );
  });

  it.effect("keeps stdout to JSON in JSON mode", () => {
    const lines: Array<string> = [];
    const json = outputFor("json");

    return Effect.gen(function* () {
      yield* json.table({
        columns: [{ key: "key", title: "KEY" }],
        rows: [{ key: "API_TOKEN" }],
        empty: "none",
      });
      yield* json.report({ title: "Deployed", fields: [], notes: [], json: { id: "version_7" } });
      yield* json.findings(FINDINGS);
      yield* json.failure("Which app?", "CliAppIdMissingError");

      const stream = yield* json.logs;

      yield* stream.push([
        {
          receivedAt: new Date("2026-10-05T10:00:00.000Z"),
          outcome: "ok",
          deliveryId: null,
          cpuTimeMs: 1,
          logs: [],
          exceptions: [],
          droppedLogs: 0,
          truncated: false,
        },
      ]);

      expect(lines.map((line) => JSON.parse(line))).toMatchObject([
        [{ key: "API_TOKEN" }],
        { id: "version_7" },
        { findings: FINDINGS.findings },
        { error: { tag: "CliAppIdMissingError", message: "Which app?" } },
        { receivedAt: "2026-10-05T10:00:00.000Z", deliveryId: null },
      ]);
      expect(lines).toHaveLength(5);
    }).pipe(Effect.scoped, captureConsole(lines));
  });
});
