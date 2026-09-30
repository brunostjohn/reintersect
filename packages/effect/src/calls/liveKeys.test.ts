import { describe, expect, it } from "@effect/vitest";
import { Duration } from "effect";
import {
  CALL_LIVE_DO_ITS_MAX,
  CALL_LIVE_REQUEST_THROTTLE_TTL,
  callListenerLeaseName,
  callLiveAgendaChecksKey,
  callLiveAgendaIndexKey,
  callLiveAgendaKey,
  callLiveDoItKey,
  callLiveDoItsKey,
  callLiveEchoesKey,
  callLiveEchoThrottleKey,
  callLiveHeadlineKey,
  callLiveMomentsKey,
  callLiveNoteKey,
  callLiveNudgeKey,
  callLiveRequestChecksKey,
  callLiveRequestThrottleKey,
  callLiveSegmentsKey,
  callLiveStateKey,
} from "./liveKeys";

describe("call live keys", () => {
  it("scopes every live key to the call's hash slot", () => {
    expect([
      callLiveSegmentsKey("call-1"),
      callLiveStateKey("call-1"),
      callLiveEchoesKey("call-1"),
      callLiveEchoThrottleKey("call-1"),
      callLiveMomentsKey("call-1"),
      callLiveHeadlineKey("call-1"),
      callLiveNudgeKey({ callId: "call-1", memberId: "member-2" }),
    ]).toStrictEqual([
      "reintersect::calls::live::{call-1}::segments",
      "reintersect::calls::live::{call-1}::state",
      "reintersect::calls::live::{call-1}::echoes",
      "reintersect::calls::live::{call-1}::echoThrottle",
      "reintersect::calls::live::{call-1}::moments",
      "reintersect::calls::live::{call-1}::headline",
      "reintersect::calls::live::{call-1}::nudge::member-2",
    ]);
  });

  it("scopes the gesture keys to the call's hash slot", () => {
    expect([
      callLiveAgendaKey("call-1"),
      callLiveAgendaIndexKey("call-1"),
      callLiveAgendaChecksKey("call-1"),
      callLiveRequestChecksKey("call-1"),
      callLiveRequestThrottleKey("call-1"),
      callLiveNoteKey({ callId: "call-1", momentId: "segment-4_note" }),
      callLiveDoItKey({ callId: "call-1", echoId: "request-7" }),
      callLiveDoItsKey("call-1"),
    ]).toStrictEqual([
      "reintersect::calls::live::{call-1}::agenda",
      "reintersect::calls::live::{call-1}::agendaIndex",
      "reintersect::calls::live::{call-1}::agendaChecks",
      "reintersect::calls::live::{call-1}::requestChecks",
      "reintersect::calls::live::{call-1}::requestThrottle",
      "reintersect::calls::live::{call-1}::note::segment-4_note",
      "reintersect::calls::live::{call-1}::doit::request-7",
      "reintersect::calls::live::{call-1}::doits",
    ]);
  });

  it("throttles requests for two minutes and keeps twenty runs", () => {
    expect(Duration.toMillis(CALL_LIVE_REQUEST_THROTTLE_TTL)).toBe(120_000);
    expect(CALL_LIVE_DO_ITS_MAX).toBe(20);
  });

  it("names the listener lease per call", () => {
    expect(callListenerLeaseName("call-1")).toBe("calls:listener:call-1");
  });
});
