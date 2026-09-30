import type { MemoryKind } from "@reintersect/agent-memory";

export const CALL_DEBRIEF_JOB_ID = "write-call-debrief";

export const CALL_DEBRIEF_JOB_OPTIONS = {
  attempts: 2,
  backoff: { type: "exponential", delay: 30_000, jitter: 0.2 },
} as const;

export const callDebriefJobKey = (callId: string, transcriptVersion: number) =>
  `call-debrief-${callId}-v${transcriptVersion}`;

export const CONTINUITY_KINDS = [
  "decision",
  "commitment",
  "work_state",
] as const satisfies ReadonlyArray<MemoryKind>;

export const DEBRIEF_FACT_LIMIT = 12;

export const DEBRIEF_OPEN_ITEM_LIMIT = 10;

export const DEBRIEF_CONTINUITY_LIMIT = 10;

export const DEBRIEF_CONSISTENCY_SCAN_LIMIT = 40;

export const DEBRIEF_CONSISTENCY_LIMIT = 6;

export const DEBRIEF_ENTITY_LIMIT = 16;

export const DEBRIEF_COUNTERPART_LIMIT = 3;

export const DEBRIEF_CONTACT_LIMIT = 5;

export const DEBRIEF_EARLIER_CALL_LIMIT = 20;

export const DEBRIEF_REPLY_LIMIT = 20;
