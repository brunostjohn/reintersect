import type { CallMirror } from "@/components/calls/callMirror";
import type { CallRecord, VisibleCallCardState } from "@/components/calls/types";
import { Array, Option, Order, pipe } from "effect";
import { deriveCallCardState } from "@/components/calls/callCardState";

export type CallsBlockCard =
  | {
      readonly kind: "call";
      readonly id: string;
      readonly createdAt: number;
      readonly call: CallRecord;
      readonly state: VisibleCallCardState;
    }
  | {
      readonly kind: "mirror";
      readonly id: string;
      readonly createdAt: number;
      readonly mirror: CallMirror;
      readonly state: VisibleCallCardState;
    };

export interface CallsBlockCardsOptions {
  readonly calls: readonly CallRecord[];
  readonly mirrors: readonly CallMirror[];
  readonly nowMs: number;
}

const NEWEST_FIRST = Order.reverse(
  Order.mapInput(Order.number, ({ createdAt }: CallsBlockCard) => createdAt),
);

const visibleState = (call: Parameters<typeof deriveCallCardState>[0], nowMs: number) =>
  Option.liftPredicate(
    deriveCallCardState(call, nowMs),
    (state): state is VisibleCallCardState => state !== "hidden",
  );

export const callsBlockCards = ({ calls, mirrors, nowMs }: CallsBlockCardsOptions) =>
  pipe(
    [
      ...Array.filterMap(calls, (call) =>
        Option.map(
          visibleState(call, nowMs),
          (state): CallsBlockCard => ({
            kind: "call",
            id: call.id,
            createdAt: call.createdAt,
            call,
            state,
          }),
        ),
      ),
      ...Array.filterMap(mirrors, (mirror) =>
        Option.map(
          visibleState(mirror, nowMs),
          (state): CallsBlockCard => ({
            kind: "mirror",
            id: mirror.id,
            createdAt: mirror.createdAt,
            mirror,
            state,
          }),
        ),
      ),
    ],
    Array.sort(NEWEST_FIRST),
  );

export const isLiveCard = ({ state }: CallsBlockCard) => state === "live" || state === "live_empty";
