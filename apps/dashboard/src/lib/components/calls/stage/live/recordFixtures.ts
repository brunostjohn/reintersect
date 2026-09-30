// i18n-ignore-file: Storybook fixture data, never rendered by the app

import type { CallTranscriptLine } from "$lib/components/calls/types";

const GRACE = { participantIdentity: "member:story-1", name: "Grace Hopper" };
const PRIYA = { participantIdentity: "guest:visitor", name: "Priya from Northwind" };
const ALAN = { participantIdentity: "member:story-2", name: "Alan Turing" };

type Speaker = typeof GRACE;

const CALL_MS = 14 * 60_000 + 32_000;

const transcript = (said: ReadonlyArray<readonly [Speaker, string, number]>) =>
  said.map(
    ([speaker, text, offsetMs], seq): CallTranscriptLine => ({
      id: `record-segment-${seq}`,
      seq: 40 + seq,
      ...speaker,
      startMs: CALL_MS + offsetMs,
      endMs: CALL_MS + offsetMs + 1800,
      text,
      final: true,
    }),
  );

const NOTHING_SAID: readonly CallTranscriptLine[] = [];

export const RECORD_TRANSCRIPTS = {
  empty: NOTHING_SAID,
  oneSpeaker: transcript([
    [GRACE, "So we agree: no launch before the audit.", 0],
    [GRACE, "The pricing page waits until the auditors sign off,", 2000],
    [GRACE, "and I'll tell the Northwind team on Friday.", 4000],
  ]),
  threeSpeakers: transcript([
    [GRACE, "So we agree: no launch before the audit.", 0],
    [PRIYA, "Northwind can live with that, as long as the annual price is ready in October.", 5000],
    [ALAN, "I'll book the auditors today and share the dates in the conversation.", 10_000],
    [GRACE, "Perfect, then that's settled.", 15_000],
  ]),
} as const;

export const RECORD_TIMELINE_ORIGIN_MS = Date.UTC(2026, 8, 27, 14, 0, 0);
