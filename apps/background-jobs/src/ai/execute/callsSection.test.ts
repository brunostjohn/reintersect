import type { AgentCall } from "#ai/calls/index";
import { describe, expect, it } from "@effect/vitest";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import { Array, HashMap, Option } from "effect";
import {
  EXECUTE_CALLS_MAX_CHARS,
  EXECUTE_CALLS_MAX_LISTED,
  executeCallsSection,
} from "./callsSection";

const call = (index: number, agreements = 1): AgentCall => ({
  id: `call-${index}`,
  postId: Option.some("post-1"),
  title: `Weekly sync ${index}`,
  url: `https://app.reintersect.com/circles/payments/conversation/post-1/call/call-${index}/summary`,
  status: "ended",
  processingStatus: "ready",
  organizer: "Ines Okafor",
  scheduledFor: Option.none(),
  plannedMinutes: Option.none(),
  startedAt: Option.some(new Date("2026-09-28T14:00:00.000Z")),
  durationSeconds: Option.some(1800),
  attended: [{ name: "Dara Quinn", guest: false }],
  invited: [],
  guestInvites: 0,
  summary: Option.some({
    schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
    headline: `Headline ${index}`,
    overview: { text: "Overview.", cites: ["s1"] },
    purposes: ["decide"],
    counterpart: null,
    nextSteps: [{ owner: "m1", text: `Follow up ${index}`, due: null, cites: ["s3"] }],
    topics: [
      {
        title: "Plan",
        purpose: "decide",
        items: Array.makeBy(agreements, (item) => ({
          _tag: "agreement" as const,
          text: `Agreed ${index}.${item} ${"x".repeat(300)}`,
          cites: ["s2"],
        })),
      },
    ],
    people: HashMap.make(["m1", { name: "Dara Quinn", guest: false }]),
    voices: { handles: new Map(), participants: [], segments: [] },
  }),
  liveHeadline: Option.none(),
  degraded: false,
  degradedGapMinutes: Option.none(),
  chatCount: 0,
});

describe("executeCallsSection", () => {
  it("lists every call newest first with its summary and the tools to read more", () => {
    const section = executeCallsSection({ postId: "post-1", calls: [call(2), call(1)], total: 2 });

    expect(section).toContain("## Calls in this conversation (2)");
    expect(section).toContain("ReadCallTranscript");
    expect(section).toContain("#### Next steps\n- Dara Quinn: Follow up 2 [s3]");
    expect(section.indexOf("Weekly sync 2")).toBeLessThan(section.indexOf("Weekly sync 1"));
    expect(section).not.toContain("shortened");
  });

  it("keeps the newest calls whole and shortens older ones to fit, saying so", () => {
    const calls = Array.makeBy(12, (index) => call(12 - index, 8));

    const section = executeCallsSection({ postId: "post-1", calls, total: 12 });

    expect(section.length).toBeLessThanOrEqual(EXECUTE_CALLS_MAX_CHARS + 2000);
    expect(section).toContain("#### Agreed on the call (not a Decision)\n- Agreed 12.0");
    expect(section).toContain("- Weekly sync 1 (call id call-1): ended");
    expect(section).not.toContain("Agreed 1.0");
    expect(section).toMatch(/\[\d+ older calls are shortened to a headline and id to fit/);
  });

  it("says how to list calls it had no room for", () => {
    const calls = Array.makeBy(EXECUTE_CALLS_MAX_LISTED, (index) => call(index));

    const section = executeCallsSection({ postId: "post-1", calls, total: 30 });

    expect(section).toContain(
      '[10 older calls are not listed; list every call with GetCalls conversationId="post-1".]',
    );
  });
});
