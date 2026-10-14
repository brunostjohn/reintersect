import type { QuietWindowConfig, QuietWindowState } from "#window/index";
import type { CircleScript, CircleState, Pending, SimulationConfig } from "./types.ts";
import { Array, Match, Option, Order, pipe } from "effect";
import { advanceQuietWindow, linkBatchFlushAt, takeLinkBatch } from "#window/index";

const ORDER_WIDTH = 10;

export type ScheduledEvent =
  | { readonly _tag: "Arrival"; readonly atMs: number }
  | { readonly _tag: "Correction"; readonly atMs: number }
  | { readonly _tag: "Place"; readonly atMs: number }
  | { readonly _tag: "Batch"; readonly atMs: number }
  | { readonly _tag: "Recheck"; readonly atMs: number };

const PRIORITY: Readonly<Record<ScheduledEvent["_tag"], number>> = {
  Arrival: 0,
  Correction: 1,
  Place: 2,
  Batch: 3,
  Recheck: 4,
};

const byTimeThenPriority = Order.combine(
  Order.mapInput(Order.number, ({ atMs }: ScheduledEvent) => atMs),
  Order.mapInput(Order.number, ({ _tag }: ScheduledEvent) => PRIORITY[_tag]),
);

export const quietDeadline = (pending: ReadonlyArray<Pending>, config: QuietWindowConfig) =>
  pipe(
    Array.reduce(pending, Option.none<QuietWindowState>(), (state, { order, atMs }) =>
      Option.some(
        advanceQuietWindow({
          state,
          arrival: { id: String(order).padStart(ORDER_WIDTH, "0"), occurredAt: atMs },
          config,
        }).state,
      ),
    ),
    Option.map(({ deadlineAt }) => deadlineAt),
  );

export const placeDeadline = (pending: ReadonlyArray<Pending>, config: SimulationConfig) =>
  Match.value(config.place).pipe(
    Match.tagsExhaustive({
      LinkBatch: () => linkBatchFlushAt(pending),
      QuietWindow: ({ window }) => quietDeadline(pending, window),
    }),
  );

export const takePlaceBatch = (pending: ReadonlyArray<Pending>, config: SimulationConfig) =>
  Match.value(config.place).pipe(
    Match.tagsExhaustive({
      LinkBatch: () => takeLinkBatch(pending),
      QuietWindow: () => [pending, Array.empty<Pending>()] as const,
    }),
  );

export interface NextEventOptions {
  readonly circle: CircleScript;
  readonly state: CircleState;
  readonly config: SimulationConfig;
}

export const nextEvent = ({ circle, state, config }: NextEventOptions) =>
  pipe(
    [
      Option.map(Array.get(circle.messages, state.arrived), ({ atMs }) => ({
        _tag: "Arrival" as const,
        atMs,
      })),
      Option.map(Array.get(circle.corrections, state.corrected), ({ atMs }) => ({
        _tag: "Correction" as const,
        atMs,
      })),
      Option.map(placeDeadline(state.pendingPlace, config), (atMs) => ({
        _tag: "Place" as const,
        atMs,
      })),
      Option.map(quietDeadline(state.pendingBatch, config.batch), (atMs) => ({
        _tag: "Batch" as const,
        atMs,
      })),
      Option.map(Array.head(state.rechecks), ({ atMs }) => ({ _tag: "Recheck" as const, atMs })),
    ],
    Array.getSomes,
    (events: ReadonlyArray<ScheduledEvent>) => Array.sort(events, byTimeThenPriority),
    Array.head,
  );
