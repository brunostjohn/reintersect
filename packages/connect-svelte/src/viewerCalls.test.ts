import { m } from "@reintersect/copy/messages";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import {
  CALL_RESOURCES,
  CANCELLED_CALL,
  DETACHED_CALL,
  ENDED_CALL,
  ENDED_WITHOUT_SUMMARY_CALL,
  LIVE_CALL,
  LIVE_EMPTY_CALL,
  SCHEDULED_CALL,
} from "./viewerCallFixtures";
import {
  callFactsLabel,
  callRsvpGroups,
  callTitle,
  viewerCallCardState,
  viewerCallsOf,
} from "./viewerCalls";

describe("viewerCallCardState", () => {
  it.each([
    ["a scheduled call", SCHEDULED_CALL, "scheduled"],
    ["a live call with people in it", LIVE_CALL, "live"],
    ["a live call nobody is in", LIVE_EMPTY_CALL, "live_empty"],
    ["an ended call with a summary", ENDED_CALL, "ended_summary"],
    ["an ended call without one", ENDED_WITHOUT_SUMMARY_CALL, "ended"],
    ["a cancelled call", CANCELLED_CALL, "cancelled"],
    ["an upcoming call the host stopped sharing", DETACHED_CALL, "detached"],
    ["a live call the host stopped sharing", { ...LIVE_CALL, detached: true }, "detached"],
  ] as const)("reads %s", (_label, call, state) => {
    expect(viewerCallCardState(call)).toBe(state);
  });

  it("keeps an ended call's summary even after the host stopped sharing it", () => {
    expect(viewerCallCardState({ ...ENDED_CALL, detached: true })).toBe("ended_summary");
  });

  it("never lets a stale detached flag revive a cancelled call", () => {
    expect(viewerCallCardState({ ...CANCELLED_CALL, detached: true })).toBe("cancelled");
  });
});

describe("viewerCallsOf", () => {
  it("keeps the header's order and skips ids the page has no call for", () => {
    const calls = viewerCallsOf(CALL_RESOURCES, [ENDED_CALL.id, "call_gone", LIVE_CALL.id]);

    expect(Array.map(calls, ({ id }) => id)).toEqual([ENDED_CALL.id, LIVE_CALL.id]);
  });
});

describe("callTitle", () => {
  it("falls back to the plain call label when the title is missing or blank", () => {
    expect(callTitle({ title: null })).toBe(m.calls_recap_call_title_fallback({ noun: "meeting" }));
    expect(callTitle({ title: "   " })).toBe(
      m.calls_recap_call_title_fallback({ noun: "meeting" }),
    );
    expect(callTitle({ title: " Launch plan " })).toBe("Launch plan");
  });
});

describe("callFactsLabel", () => {
  it("counts only the people who joined, next to the call's length", () => {
    expect(callFactsLabel(ENDED_CALL)).toBe(
      `${m.calls_format_duration_minutes({ minutes: 42 })} · ${m.calls_format_people({ count: 5 })}`,
    );
  });

  it("says a short call lasted under a minute", () => {
    expect(callFactsLabel({ ...ENDED_CALL, durationSeconds: 12 })).toBe(
      `${m.calls_format_length_under_a_minute()} · ${m.calls_format_people({ count: 5 })}`,
    );
  });
});

describe("callRsvpGroups", () => {
  it("groups invited people by their answer in the dashboard's order", () => {
    const groups = callRsvpGroups(SCHEDULED_CALL);

    expect(
      Array.map(groups, ({ key, label, people }) => [key, label, Array.map(people, (p) => p.key)]),
    ).toEqual([
      ["going", m.calls_recap_rsvp_going(), ["actor_mara", "actor_aaron"]],
      ["maybe", m.calls_recap_rsvp_maybe(), ["actor_dev"]],
      ["declined", m.calls_recap_rsvp_declined(), ["actor_sam"]],
      ["pending", m.calls_recap_rsvp_pending(), ["actor_lena"]],
    ]);
  });

  it("leaves out people who were never invited and empty answers", () => {
    expect(callRsvpGroups(LIVE_CALL)).toEqual([]);
  });
});
