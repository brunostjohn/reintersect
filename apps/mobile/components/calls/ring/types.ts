import type { DmCallPartner } from "@/components/calls/dm/types";

export type IncomingCallPhase = "ringing" | "joining" | "missed";

export interface LatchedRing {
  readonly callId: string;
  readonly createdAt: number;
  readonly caller: DmCallPartner;
}
