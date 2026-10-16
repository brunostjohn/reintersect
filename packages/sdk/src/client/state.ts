import type { ReintersectAppBlockSchema } from "@reintersect/api/apps";
import type { AnyBlockDef } from "#app/blockBase";
import type { AppBlock } from "./inputTypes";
import {
  REINTERSECT_APP_MAX_STATE_MATCH_KEYS,
  ReintersectAppBlockNotFoundError,
  ReintersectAppJsonObjectSchema,
  ReintersectAppStateMatchSchema,
} from "@reintersect/api/apps";
import { Data, Effect, Option, Schema } from "effect";
import { decode, encode, encodePartial, stateSchemaOf } from "#effect/state";
import {
  ReintersectSdkInvalidInputError,
  ReintersectSdkInvalidResponseError,
  reintersectSdkErrorFields,
} from "#errors";

type WireBlock = typeof ReintersectAppBlockSchema.Type;

export type StateEncoding = "full" | "partial";

interface EncodeStateOptions {
  readonly encoding: StateEncoding;
  readonly field: string;
}

const invalidInput = (message: string, field: string) =>
  new ReintersectSdkInvalidInputError({ ...reintersectSdkErrorFields(message, [field]) });

export const jsonObject = (value: unknown, field: string) =>
  Schema.decodeUnknown(ReintersectAppJsonObjectSchema)(value).pipe(
    Effect.catchTag("ParseError", () =>
      Effect.fail(invalidInput(`The ${field} must be a JSON object.`, field)),
    ),
  );

export const encodeBlockState = Effect.fn("ReintersectAppClient.encodeState")(function* (
  block: AnyBlockDef,
  value: unknown,
  options: EncodeStateOptions,
) {
  const encoded = yield* Option.match(stateSchemaOf(block), {
    onNone: () => Effect.succeed(value),
    onSome: (schema) =>
      (options.encoding === "partial" ? encodePartial(schema, value) : encode(schema, value)).pipe(
        Effect.catchTag("ReintersectAppSchemaRejectedError", ({ message }) =>
          Effect.fail(invalidInput(message, options.field)),
        ),
      ),
  });

  return yield* jsonObject(encoded, options.field);
});

export const encodeStateMatch = Effect.fn("ReintersectAppClient.encodeStateMatch")(function* (
  block: AnyBlockDef,
  value: unknown,
) {
  const encoded = yield* encodeBlockState(block, value, {
    encoding: "partial",
    field: "stateMatch",
  });

  return yield* Schema.decodeUnknown(ReintersectAppStateMatchSchema)(encoded).pipe(
    Effect.catchTag("ParseError", () =>
      Effect.fail(
        invalidInput(
          `The stateMatch accepts at most ${REINTERSECT_APP_MAX_STATE_MATCH_KEYS} keys with string, number, boolean, or null values.`,
          "stateMatch",
        ),
      ),
    ),
  );
});

const decodeState = (block: AnyBlockDef, state: unknown) =>
  Option.match(stateSchemaOf(block), {
    onNone: () => Effect.succeed(state),
    onSome: (schema) =>
      decode(schema, state).pipe(
        Effect.catchTag("ReintersectAppSchemaRejectedError", () =>
          Effect.fail(
            new ReintersectSdkInvalidResponseError({
              ...reintersectSdkErrorFields(
                `Reintersect returned state that does not match the ${block.type} schema.`,
              ),
              reason: "invalid-body",
            }),
          ),
        ),
      ),
  });

export const typedBlock = <T extends AnyBlockDef>(block: T, wire: WireBlock) =>
  Effect.map(
    decodeState(block, wire.state),
    (state) => ({ ...wire, type: block.type, state }) as AppBlock<T>,
  );

export const requireBlockType = (block: AnyBlockDef, wire: WireBlock) =>
  wire.type === block.type
    ? Effect.succeed(wire)
    : Effect.fail(
        new ReintersectAppBlockNotFoundError({
          message: `Block ${wire.id} is not a ${block.type} block.`,
          path: Data.tuple(),
          blockId: wire.id,
        }),
      );
