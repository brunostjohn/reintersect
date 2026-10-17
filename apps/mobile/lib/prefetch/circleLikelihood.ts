import type { CircleSignal } from "@/components/circlesAll/circleSignals";
import { Array, Order } from "effect";
import { isPinned, needsYou, PIN_ORDER } from "@/components/circlesAll/circleRanking";

const isUnread = (signal: CircleSignal) => !signal.muted && signal.hasNew;

const LIKELY_CIRCLE_ORDER = Order.combineAll<CircleSignal>([
  Order.mapInput(Order.boolean, (signal: CircleSignal) => !isUnread(signal)),
  Order.mapInput(Order.boolean, (signal: CircleSignal) => !needsYou(signal)),
  Order.mapInput(Order.boolean, (signal: CircleSignal) => !isPinned(signal)),
  PIN_ORDER,
  Order.reverse(
    Order.mapInput(Order.number, ({ lastVisitedAt }: CircleSignal) => lastVisitedAt ?? 0),
  ),
  Order.reverse(
    Order.mapInput(Order.number, ({ lastActivityAt }: CircleSignal) => lastActivityAt ?? 0),
  ),
]);

export const likelyCircles = <S extends CircleSignal>(signals: ReadonlyArray<S>) =>
  Array.sort(signals, LIKELY_CIRCLE_ORDER);
