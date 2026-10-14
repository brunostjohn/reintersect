import type { CallCardState } from "$lib/components/calls/callCardState";
import type { CallMirror } from "$lib/components/calls/callMirror";
import type { CallRecord } from "$lib/components/calls/callRecord";
import { Array, Option, Order, pipe } from "effect";
import { deriveCallCardState } from "$lib/components/calls/callCardState";

export const CALLS_BLOCK_SHOWN = 3;

type VisibleCardState = Exclude<CallCardState, "hidden">;

export type CallsBlockCard =
  | {
      readonly kind: "call";
      readonly id: string;
      readonly createdAt: number;
      readonly call: CallRecord;
      readonly state: VisibleCardState;
    }
  | {
      readonly kind: "mirror";
      readonly id: string;
      readonly createdAt: number;
      readonly mirror: CallMirror;
      readonly state: VisibleCardState;
    };

export interface CallsBlockCardsOptions {
  readonly calls: readonly CallRecord[];
  readonly mirrors: readonly CallMirror[];
  readonly nowMs: number;
}

const NEWEST_FIRST = Order.reverse(
  Order.mapInput(Order.number, ({ createdAt }: CallsBlockCard) => createdAt),
);

const visible = (state: CallCardState): state is VisibleCardState => state !== "hidden";

export const callsBlockCards = ({ calls, mirrors, nowMs }: CallsBlockCardsOptions) =>
  pipe(
    [
      ...Array.filterMap(calls, (call) => {
        const state = deriveCallCardState(call, nowMs);

        return visible(state)
          ? Option.some<CallsBlockCard>({
              kind: "call",
              id: call.id,
              createdAt: call.createdAt,
              call,
              state,
            })
          : Option.none();
      }),
      ...Array.filterMap(mirrors, (mirror) => {
        const state = deriveCallCardState(mirror, nowMs);

        return visible(state)
          ? Option.some<CallsBlockCard>({
              kind: "mirror",
              id: mirror.id,
              createdAt: mirror.createdAt,
              mirror,
              state,
            })
          : Option.none();
      }),
    ],
    Array.sort(NEWEST_FIRST),
  );

export const isLiveCard = ({ state }: CallsBlockCard) => state === "live" || state === "live_empty";

export const shownCallsBlockCards = (cards: readonly CallsBlockCard[], expanded: boolean) =>
  expanded
    ? cards
    : Array.filter(cards, (card, index) => index < CALLS_BLOCK_SHOWN || isLiveCard(card));
