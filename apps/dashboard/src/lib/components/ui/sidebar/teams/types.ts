import type { MyCirclesResult } from "@reintersect/zero";
import type { CircleSignal } from "$lib/components/circlesAll/circleSignals";

export type SidebarMembership = MyCirclesResult[number];

export type SidebarCircleSignal = CircleSignal<SidebarMembership>;
