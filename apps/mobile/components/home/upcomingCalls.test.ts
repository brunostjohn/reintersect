/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { UpcomingCall, UpcomingMirror } from "./upcomingCalls";
import { orderUpcoming } from "./upcomingCalls";

const NOW = Date.UTC(2026, 9, 7, 12);
const HOUR = 3_600_000;

const row = (id: string, status: "live" | "scheduled", at: number | null) => ({
  id,
  status,
  startedAt: status === "live" ? at : null,
  scheduledFor: status === "scheduled" ? at : null,
});

const call = (...args: Parameters<typeof row>) => row(...args) as unknown as UpcomingCall;

const mirror = (...args: Parameters<typeof row>) => row(...args) as unknown as UpcomingMirror;

it("puts live calls first, then scheduled ones by start, across calls and mirrors", () => {
  const entries = orderUpcoming({
    calls: [call("later", "scheduled", NOW + 5 * HOUR), call("live", "live", NOW - HOUR)],
    mirrors: [
      mirror("mirror-soon", "scheduled", NOW + HOUR),
      mirror("mirror-far", "scheduled", NOW + 30 * 24 * HOUR),
    ],
    nowMs: NOW,
  });

  expect(entries.map(({ kind, call: { id } }) => `${kind}:${id}`)).toEqual([
    "call:live",
    "mirror:mirror-soon",
    "call:later",
  ]);
});
