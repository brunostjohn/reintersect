import type { Call } from "@reintersect/database/generatedClient";

export const RECONCILABLE_CALL_SELECT = {
  id: true,
  roomName: true,
  organizationId: true,
  teamId: true,
  createdById: true,
  startedAt: true,
  lastMemberLeftAt: true,
  createdBy: { select: { userId: true } },
} as const;

export interface ReconcilableCall
  extends Pick<
    Call,
    | "id"
    | "roomName"
    | "organizationId"
    | "teamId"
    | "createdById"
    | "startedAt"
    | "lastMemberLeftAt"
  > {
  readonly createdBy: { readonly userId: string };
}

export type LiveCallOutcome = "live" | "ended" | "skipped";

export type StuckProcessingCall = Pick<Call, "id" | "processingStatus">;
