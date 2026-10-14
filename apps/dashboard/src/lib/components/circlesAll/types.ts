import type { MyCirclesResult } from "@reintersect/zero";
import type { CircleSignal } from "./circleSignals";

export type CirclesAllMembership = MyCirclesResult[number];

export type CirclesAllSignal = CircleSignal<CirclesAllMembership>;
