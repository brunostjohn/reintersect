/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { UpcomingCallRow, UpcomingMirror } from "./upcomingCalls";
import { orderUpcoming, pairPartnerId } from "./upcomingCalls";

const NOW = Date.UTC(2026, 9, 7, 12);
const HOUR = 3_600_000;

const row = (id: string, status: "live" | "scheduled", at: number | null) => ({
  id,
  status,
  startedAt: status === "live" ? at : null,
  scheduledFor: status === "scheduled" ? at : null,
  postId: `post-${id}`,
  dmMemberAId: null,
  dmMemberBId: null,
});

const call = (...args: Parameters<typeof row>) => row(...args) as unknown as UpcomingCallRow;

const pair = (...args: Parameters<typeof row>) =>
  ({
    ...row(...args),
    postId: null,
    dmMemberAId: "member-ada",
    dmMemberBId: "member-kai",
  }) as unknown as UpcomingCallRow;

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

it("includes 1:1 calls as pair entries and drops calls with neither a conversation nor a pair", () => {
  const orphan = {
    ...row("orphan", "scheduled", NOW + HOUR),
    postId: null,
  } as unknown as UpcomingCallRow;
  const entries = orderUpcoming({
    calls: [pair("one-on-one", "scheduled", NOW + 2 * HOUR), orphan, call("circle", "live", NOW)],
    mirrors: [],
    nowMs: NOW,
  });

  expect(entries.map(({ kind, call: { id } }) => `${kind}:${id}`)).toEqual([
    "call:circle",
    "pair:one-on-one",
  ]);
});

it("finds the other person on a 1:1 call", () => {
  const pairCall = { dmMemberAId: "member-ada", dmMemberBId: "member-kai" };

  expect(pairPartnerId(pairCall, "member-ada")).toBe("member-kai");
  expect(pairPartnerId(pairCall, "member-kai")).toBe("member-ada");
});
