import type { AppSpec, BlockSpec } from "#app/specTypes";
import { describe, expect, it } from "@effect/vitest";
import { defineBlock } from "@reintersect/sdk/app";
import { type } from "arktype";
import { Effect } from "effect";
import { z } from "zod";
import { schemaFindings } from "#cli/checks/schemas";
import { stateFindings } from "#cli/checks/state";
import { goodApp } from "./fixtures";
import { codes } from "./support";

const defineLoose = defineBlock as unknown as (options: object) => { readonly "~spec": BlockSpec };

const looseSpec = (options: object): AppSpec => ({
  ...goodApp["~spec"],
  blocks: [defineLoose({ props: z.object({ title: z.string() }), ...options })["~spec"]],
});

describe("reintersect check schemas", () => {
  it.effect("accepts schemas that convert cleanly", () =>
    Effect.gen(function* () {
      expect(yield* schemaFindings(goodApp["~spec"])).toStrictEqual([]);
      expect(yield* stateFindings(goodApp["~spec"].blocks)).toStrictEqual([]);
    }),
  );

  it.effect("rejects state that transforms when it's parsed", () =>
    Effect.gen(function* () {
      const spec = looseSpec({
        type: "dates",
        state: z.object({ due: z.string().transform((value) => value.length) }),
        initialState: { due: "soon" },
      });

      const findings = yield* schemaFindings(spec);

      expect(codes(findings)).toStrictEqual(["state-transform"]);
      expect(findings[0]?.message).toContain('Block "dates" state');
    }),
  );

  it.effect("reports schemas that can't become JSON Schema", () =>
    Effect.gen(function* () {
      const spec = looseSpec({
        type: "morphs",
        props: type({ title: "string", when: "string.date.parse" }),
        state: z.object({}),
        initialState: {},
      });

      const findings = yield* schemaFindings(spec);
      const failed = findings.find(({ code }) => code === "schema-json-failed");

      expect(failed?.message).toBe(
        `Block "morphs" props uses an ArkType schema that JSON Schema can't describe.`,
      );
      expect(failed?.hint).toContain("string.date.parse");
    }),
  );

  it.effect("reports computed defaults whose JSON Schema captures one value", () =>
    Effect.gen(function* () {
      const spec = looseSpec({
        type: "defaults",
        props: z.object({ title: z.string(), seed: z.number().default(() => Math.random()) }),
        state: z.object({}),
        initialState: {},
      });

      const findings = yield* schemaFindings(spec);

      expect(codes(findings)).toStrictEqual(["default-drift"]);
      expect(findings[0]?.message).toContain('"seed"');
    }),
  );

  it.effect("finds state rules that span fields", () =>
    Effect.gen(function* () {
      const spec = looseSpec({
        type: "window",
        state: z
          .object({ status: z.enum(["draft", "scheduled"]), at: z.string().optional() })
          .refine((state) => state.status === "draft" || state.at !== undefined, {
            message: "Scheduled windows need a time",
          }),
        initialState: { status: "draft" },
      });

      const findings = yield* stateFindings(spec.blocks);

      expect(codes(findings)).toStrictEqual(["state-cross-field"]);
      expect(findings[0]?.message).toContain('"status"');
    }),
  );

  it.effect("warns about state that unions object shapes", () =>
    Effect.gen(function* () {
      const spec = looseSpec({
        type: "shapes",
        state: z.union([
          z.object({ kind: z.literal("idle") }),
          z.object({ kind: z.literal("running"), startedAt: z.string() }),
        ]),
        initialState: { kind: "idle" },
      });

      expect(codes(yield* stateFindings(spec.blocks))).toContain("state-union");
    }),
  );

  it.effect("doesn't call one object shape a union", () =>
    Effect.gen(function* () {
      const spec = looseSpec({
        type: "empty",
        state: z.union([z.object({}), z.array(z.unknown())]),
        initialState: {},
      });

      expect(codes(yield* stateFindings(spec.blocks))).not.toContain("state-union");
    }),
  );

  it.effect("rejects an initial state its schema refuses", () =>
    Effect.gen(function* () {
      const spec = looseSpec({
        type: "broken",
        state: z.object({ count: z.number() }),
        initialState: { count: "one" },
      });

      expect(codes(yield* stateFindings(spec.blocks))).toStrictEqual(["state-initial-invalid"]);
    }),
  );
});
