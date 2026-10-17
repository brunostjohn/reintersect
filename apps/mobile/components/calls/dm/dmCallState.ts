import type { DmCall } from "./types";
import { DM_CALL_RING_MS } from "@reintersect/effect/schema";

type CallOutcome = Pick<DmCall, "createdById" | "ringOutcome" | "status">;

type IncomingRing = CallOutcome & Pick<DmCall, "createdAt" | "scheduledFor">;

type OutgoingRing = CallOutcome & {
  readonly participants: readonly Pick<DmCall["participants"][number], "memberId" | "present">[];
};

export const isCallClosed = ({ status }: Pick<DmCall, "status">) =>
  status === "ended" || status === "cancelled";

export const isWithinRingWindow = (createdAt: number, nowMs: number) =>
  createdAt > nowMs - DM_CALL_RING_MS;

export interface RingingForViewerOptions {
  readonly call: IncomingRing;
  readonly viewerMemberId: string;
  readonly nowMs: number;
}

export const isRingingForViewer = ({ call, viewerMemberId, nowMs }: RingingForViewerOptions) =>
  call.createdById !== viewerMemberId &&
  call.ringOutcome === null &&
  call.scheduledFor === null &&
  !isCallClosed(call) &&
  isWithinRingWindow(call.createdAt, nowMs);

export const isUnanswered = (call: CallOutcome, viewerMemberId: string) =>
  call.createdById === viewerMemberId &&
  (call.ringOutcome === "declined" || call.ringOutcome === "missed");

export interface RingingOutOptions {
  readonly call: OutgoingRing;
  readonly viewerMemberId: string;
  readonly partnerMemberId: string;
}

export const isRingingOut = ({ call, viewerMemberId, partnerMemberId }: RingingOutOptions) =>
  call.createdById === viewerMemberId &&
  call.ringOutcome === null &&
  !isCallClosed(call) &&
  !call.participants.some(({ memberId, present }) => memberId === partnerMemberId && present);
