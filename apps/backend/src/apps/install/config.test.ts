import type { ReintersectAppJsonSchema } from "@reintersect/api/apps";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { validateInstallConfig } from "./config";
import { AppInstallConfigInvalidError } from "./errors";

const schema = {
  type: "object",
  properties: {
    channel: { type: "string", minLength: 2 },
    retries: { type: "integer", minimum: 0 },
    mode: { enum: ["fast", "safe"] },
    routing: {
      type: "object",
      properties: { team: { type: "string" }, priority: { type: "integer" } },
      required: ["team"],
    },
  },
  required: ["channel"],
  additionalProperties: false,
} as ReintersectAppJsonSchema;

const issuesOf = (config: Parameters<typeof validateInstallConfig>[0]["config"]) =>
  validateInstallConfig({ schema, config }).pipe(
    Effect.flip,
    Effect.map(({ issues }) => issues),
  );

describe("validateInstallConfig", () => {
  it.effect("accepts a config that satisfies the schema", () =>
    Effect.gen(function* () {
      const config = { channel: "#deploys", retries: 2, mode: "safe", routing: { team: "web" } };

      expect(yield* Effect.exit(validateInstallConfig({ schema, config }))).toStrictEqual(
        Exit.succeed(config),
      );
    }),
  );

  it.effect("reports missing, unknown and mistyped top-level keys in that order", () =>
    Effect.gen(function* () {
      expect(yield* issuesOf({ retries: "two", extra: true })).toEqual([
        { key: "channel", problem: "missing" },
        { key: "extra", problem: "unknown" },
        { key: "retries", problem: "type" },
      ]);
    }),
  );

  it.effect("reports constraint and nested failures on the top-level key, once each", () =>
    Effect.gen(function* () {
      expect(
        yield* issuesOf({ channel: "x", mode: "slow", routing: { team: 5, priority: "high" } }),
      ).toEqual([
        { key: "channel", problem: "type" },
        { key: "mode", problem: "type" },
        { key: "routing", problem: "type" },
      ]);
    }),
  );

  it.effect("treats every key as unknown when the app declares no install config", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        validateInstallConfig({ schema: undefined, config: { channel: "#deploys" } }),
      );

      expect(exit).toStrictEqual(
        Exit.fail(
          new AppInstallConfigInvalidError({ issues: [{ key: "channel", problem: "unknown" }] }),
        ),
      );
    }),
  );

  it.effect("refuses configs over the size cap before validating", () =>
    Effect.gen(function* () {
      expect(yield* issuesOf({ channel: "x".repeat(17 * 1024) })).toEqual([
        { key: "", problem: "too-large" },
      ]);
    }),
  );
});
