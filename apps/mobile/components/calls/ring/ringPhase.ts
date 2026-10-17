import type { DmCall } from "@/components/calls/dm/types";
import type { LatchedRing } from "./types";
import { DM_CALL_RING_MS } from "@reintersect/effect/schema";
import { isCallClosed, isWithinRingWindow } from "@/components/calls/dm/dmCallState";

export const MISSED_SHOWN_MS = 8000;

const LIVE_CALL_PATH = /\/call\/[^/]+\/live\/?$|\/person\/[^/]+\/call\/[^/]+\/?$/;

export const isLiveCallPath = (pathname: string) => LIVE_CALL_PATH.test(pathname);

interface RingRow {
  readonly id: string;
  readonly createdAt: number;
}

export interface FreshRingOptions<Row extends RingRow> {
  readonly rows: readonly Row[];
  readonly settled: ReadonlySet<string>;
  readonly nowMs: number;
}

export const freshRing = <Row extends RingRow>({ rows, settled, nowMs }: FreshRingOptions<Row>) =>
  rows.find((row) => !settled.has(row.id) && isWithinRingWindow(row.createdAt, nowMs));

type TrackedRing = Pick<LatchedRing, "callId" | "createdAt">;

export interface RingTrackedOptions {
  readonly latched: TrackedRing | null;
  readonly settled: ReadonlySet<string>;
  readonly nowMs: number;
}

export const isRingTracked = ({ latched, settled, nowMs }: RingTrackedOptions) =>
  latched !== null &&
  !settled.has(latched.callId) &&
  nowMs < latched.createdAt + DM_CALL_RING_MS + MISSED_SHOWN_MS;

export interface RingPhaseOptions {
  readonly latched: TrackedRing | null;
  readonly call: Pick<DmCall, "ringOutcome" | "status"> | undefined;
  readonly settled: ReadonlySet<string>;
  readonly joiningId: string | null;
  readonly pathname: string;
  readonly nowMs: number;
}

export const ringPhase = ({
  latched,
  call,
  settled,
  joiningId,
  pathname,
  nowMs,
}: RingPhaseOptions) => {
  if (latched === null || settled.has(latched.callId)) return null;
  if (pathname.includes(`/call/${latched.callId}`)) return null;
  if (joiningId === latched.callId) return "joining";

  const ringEndsAt = latched.createdAt + DM_CALL_RING_MS;
  const ringing = nowMs < ringEndsAt ? "ringing" : null;
  const missed = nowMs < ringEndsAt + MISSED_SHOWN_MS ? "missed" : null;

  if (call === undefined) return ringing;
  if (call.ringOutcome === "missed") return missed;
  if (call.ringOutcome !== null) return null;
  if (isCallClosed(call)) return missed;

  return ringing ?? missed;
};
