import { describe, expect, it } from "@effect/vitest";
import { defineBlock as defineStandardBlock } from "@reintersect/sdk/app";
import { defineBlock } from "@reintersect/sdk/effect/app";
import { Effect, Either, Exit, Option, Schema } from "effect";
import { z } from "zod";
import { decode, encode, encodePartial, stateSchemaOf } from "#effect/state";

const LaunchState = Schema.Struct({
  status: Schema.Literal("open", "shipped"),
  shippedAt: Schema.optional(Schema.DateFromString),
});

const Launch = defineBlock({
  type: "launch",
  props: Schema.Struct({}),
  state: LaunchState,
  initialState: { status: "open" },
});

const Plain = defineStandardBlock({
  type: "plain",
  props: z.object({}),
  state: z.object({ status: z.string() }),
  initialState: { status: "open" },
});

const SHIPPED_AT = "2026-10-05T09:30:00.000Z";

describe("Effect block state", () => {
  it("finds the state schema on Effect blocks only", () => {
    expect(Option.isSome(stateSchemaOf(Launch))).toBe(true);
    expect(stateSchemaOf(Plain)).toEqual(Option.none());
    expect(stateSchemaOf(undefined)).toEqual(Option.none());
  });

  it("encodes and decodes full and partial state", () => {
    const schema = Option.getOrThrow(stateSchemaOf(Launch));

    expect(encode(schema, { status: "shipped", shippedAt: new Date(SHIPPED_AT) })).toEqual(
      Either.right({ status: "shipped", shippedAt: SHIPPED_AT }),
    );
    expect(decode(schema, { status: "shipped", shippedAt: SHIPPED_AT })).toEqual(
      Either.right({ status: "shipped", shippedAt: new Date(SHIPPED_AT) }),
    );
    expect(encodePartial(schema, { shippedAt: new Date(SHIPPED_AT) })).toEqual(
      Either.right({ shippedAt: SHIPPED_AT }),
    );
  });

  it.effect("fails every direction with a state schema rejection", () =>
    Effect.gen(function* () {
      const schema = Option.getOrThrow(stateSchemaOf(Launch));
      const partialUnsupported = Schema.make<unknown, unknown, never>(
        Schema.Struct({ status: Schema.String }).pipe(
          Schema.transform(Schema.Struct({ label: Schema.String }), {
            strict: true,
            decode: ({ status }) => ({ label: status }),
            encode: ({ label }) => ({ status: label }),
          }),
        ).ast,
      );

      const failures = yield* Effect.forEach(
        [
          encode(schema, { status: "closed" }),
          decode(schema, { status: 1 }),
          encodePartial(schema, { status: "closed" }),
          encodePartial(partialUnsupported, {}),
        ],
        Effect.flip,
      );

      expect(failures.map(({ _tag, target }) => ({ _tag, target }))).toEqual(
        Array.from({ length: 4 }, () => ({
          _tag: "ReintersectAppSchemaRejectedError",
          target: "state",
        })),
      );
      expect(yield* Effect.exit(encode(schema, { status: "open" }))).toEqual(
        Exit.succeed({ status: "open" }),
      );
    }),
  );
});
