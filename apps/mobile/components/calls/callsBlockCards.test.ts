/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { CallMirror } from "./callMirror";
import type { CallRecord } from "./types";
import { callsBlockCards, isLiveCard } from "./callsBlockCards";

const NOW = Date.UTC(2026, 9, 7, 12);

const base = {
  scheduledFor: null,
  startedAt: NOW - 60_000,
  presentCount: 1,
  processingStatus: "pending" as const,
  recapDeletedAt: null,
};

const call = (id: string, createdAt: number, status: CallRecord["status"]) =>
  ({ ...base, id, createdAt, status, participants: [] }) as unknown as CallRecord;

const mirror = (id: string, createdAt: number, status: CallMirror["status"]) =>
  ({ ...base, id, createdAt, status }) as unknown as CallMirror;

it("merges calls and mirrors newest first and hides cancelled ones", () => {
  const cards = callsBlockCards({
    calls: [call("old", 1, "ended"), call("gone", 5, "cancelled")],
    mirrors: [mirror("new", 3, "live"), mirror("dropped", 4, "cancelled")],
    nowMs: NOW,
  });

  expect(cards.map(({ kind, id }) => [kind, id])).toEqual([
    ["mirror", "new"],
    ["call", "old"],
  ]);
  expect(cards.map(isLiveCard)).toEqual([true, false]);
});

it("derives an ended mirror's state without participants", () => {
  const [card] = callsBlockCards({
    calls: [],
    mirrors: [{ ...mirror("ended", 1, "ended"), processingStatus: "ready" }],
    nowMs: NOW,
  });

  expect(card?.state).toBe("ended_summary");
});
