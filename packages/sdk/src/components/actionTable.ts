import { Array, Effect, Option, pipe, Ref } from "effect";

export interface ActionCall {
  readonly name: string;
  readonly args?: unknown;
}

export interface ActionTable {
  readonly refFor: (call: ActionCall) => Effect.Effect<string>;
  readonly calls: Effect.Effect<ReadonlyArray<readonly [string, ActionCall]>>;
}

const refAt = (index: number) => `a${index}`;

const sameCall = (left: ActionCall, right: ActionCall) =>
  left.name === right.name && JSON.stringify(left.args) === JSON.stringify(right.args);

export const makeActionTable = Effect.map(
  Ref.make<ReadonlyArray<ActionCall>>([]),
  (registered): ActionTable => ({
    refFor: (call) =>
      Ref.modify(registered, (current) =>
        pipe(
          Array.findFirstIndex(current, (existing) => sameCall(existing, call)),
          Option.match({
            onNone: () => [refAt(current.length), Array.append(current, call)] as const,
            onSome: (index) => [refAt(index), current] as const,
          }),
        ),
      ),
    calls: Effect.map(
      Ref.get(registered),
      Array.map((call, index) => [refAt(index), call] as const),
    ),
  }),
);
