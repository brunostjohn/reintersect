import type { MemoryExtractionOutcome } from "#memory/types";

export const IMMEDIATE_RESCHEDULE_MS = 0;

export const NOTHING_EXTRACTED: MemoryExtractionOutcome = {
  counters: {
    added: 0,
    blockedByForget: 0,
    droppedInvalid: 0,
    droppedSecret: 0,
    skippedDuplicate: 0,
    superseded: 0,
  },
  eventsRemain: false,
};
