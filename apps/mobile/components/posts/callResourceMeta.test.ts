/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { m } from "@reintersect/copy/messages";
import {
  callReferenceHeadline,
  callReferenceWhen,
  referenceDurationLabel,
  resourceCallId,
} from "./callResourceMeta";

const STARTED = new Date(2020, 2, 4, 10).getTime();

const CALL_RESOURCE = {
  provider: "Reintersect" as const,
  externalRef: "reintersect:call:call-1",
  url: "https://app.reintersect.com/circles/platform/conversation/post_runbook/call/call-1/summary",
  title: "Calls rollout",
  description: "",
  state: null,
  authorLogin: null,
  authorName: null,
  authorAvatarUrl: null,
  externalCreatedAt: null,
  externalUpdatedAt: null,
  details: { _tag: "reintersect", kind: "call", callId: "call-1" } as const,
  syncedAt: STARTED,
};

it("finds the call behind a synced Reintersect resource", () => {
  expect(resourceCallId(CALL_RESOURCE)).toBe("call-1");
  expect(resourceCallId({ ...CALL_RESOURCE, syncedAt: null })).toBeUndefined();
  expect(
    resourceCallId({
      ...CALL_RESOURCE,
      externalRef: "reintersect:post:post-1",
      details: { _tag: "reintersect", kind: "post", postId: "post-1" },
    }),
  ).toBeUndefined();
  expect(resourceCallId(undefined)).toBeUndefined();
});

it("reads the recap headline, or the live headline while the call runs", () => {
  expect(
    callReferenceHeadline({ status: "ended", summary: { headline: " Ships Thursday " } }),
  ).toBe("Ships Thursday");
  expect(callReferenceHeadline({ status: "live", liveHeadline: "Rollout" })).toBe("Rollout");
  expect(callReferenceHeadline({ status: "ended", liveHeadline: "Rollout" })).toBeUndefined();
  expect(callReferenceHeadline({ status: "ended", summary: { headline: "  " } })).toBeUndefined();
});

it("says live, or the start day and rounded duration, like the web", () => {
  expect(callReferenceWhen({ status: "live", startedAt: STARTED, durationSeconds: 60 })).toBe(
    m.editor_references_call_live(),
  );
  expect(callReferenceWhen({ status: "ended", startedAt: STARTED, durationSeconds: 3900 })).toBe(
    "Mar 4, 2020 · 1h 5m",
  );
  expect(callReferenceWhen({ status: "scheduled", scheduledFor: STARTED })).toBe("Mar 4, 2020");
  expect(callReferenceWhen({ status: "scheduled" })).toBeUndefined();
});

it("drops durations under a minute", () => {
  expect(referenceDurationLabel(20)).toBeUndefined();
  expect(referenceDurationLabel(2040)).toBe(m.common_time_minutes_compact({ minutes: 34 }));
  expect(referenceDurationLabel(7200)).toBe(m.editor_references_duration_hours({ hours: 2 }));
});
