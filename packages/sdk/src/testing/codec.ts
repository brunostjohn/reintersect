import type { AnyBlockDef } from "#app/blockBase";
import { Effect, Option, Predicate } from "effect";
import { decode, encode, stateSchemaOf } from "#effect/state";

type StateRecord = Readonly<Record<string, unknown>>;

const asRecord = (value: unknown): StateRecord => (Predicate.isRecord(value) ? value : {});

export const decodeState = (block: AnyBlockDef, stored: StateRecord) =>
  Option.match(stateSchemaOf(block), {
    onNone: () => Effect.succeed<unknown>(stored),
    onSome: (schema) => Effect.orDie(decode(schema, stored)),
  });

export const encodeState = (block: AnyBlockDef, state: unknown) =>
  Option.match(stateSchemaOf(block), {
    onNone: () => Effect.succeed(asRecord(state)),
    onSome: (schema) => Effect.map(Effect.orDie(encode(schema, state)), asRecord),
  });

export const mergeState = (block: AnyBlockDef, stored: StateRecord, patch: unknown) =>
  Effect.flatMap(decodeState(block, stored), (current) =>
    encodeState(block, { ...asRecord(current), ...asRecord(patch) }),
  );
