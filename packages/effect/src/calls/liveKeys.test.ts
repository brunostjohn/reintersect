import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  callEvalObjectKey,
  callListenerLeaseName,
  callLiveAgendaKey,
  callLiveBufferKey,
  callLiveDoItKey,
  callLiveDoItsKey,
  callLiveEchoesKey,
  callLiveEchoThrottleKey,
  callLiveEvalKey,
  callLiveHeadlineKey,
  callLiveMinuteBudgetKey,
  callLiveMomentsKey,
  callLiveNudgeKey,
  callLiveRequestThrottleKey,
  callLiveSegmentsKey,
  callLiveSpeakersKey,
  callLiveStateKey,
  callLiveTopicsKey,
  callRoomBufferObjectKey,
  parseCallEvalObjectKey,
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
      callLiveTopicsKey("call-1"),
      callLiveMinuteBudgetKey("call-1"),
      callLiveNudgeKey({ callId: "call-1", memberId: "member-2" }),
    ]).toStrictEqual([
      "reintersect::calls::live::{call-1}::segments",
      "reintersect::calls::live::{call-1}::state",
      "reintersect::calls::live::{call-1}::echoes",
      "reintersect::calls::live::{call-1}::echoThrottle",
      "reintersect::calls::live::{call-1}::moments",
      "reintersect::calls::live::{call-1}::headline",
      "reintersect::calls::live::{call-1}::topics",
      "reintersect::calls::live::{call-1}::minuteBudget",
      "reintersect::calls::live::{call-1}::nudge::member-2",
    ]);
  });

  it("scopes the gesture keys to the call's hash slot", () => {
    expect([
      callLiveAgendaKey("call-1"),
      callLiveRequestThrottleKey("call-1"),
      callLiveDoItKey({ callId: "call-1", echoId: "request-7" }),
      callLiveDoItsKey("call-1"),
    ]).toStrictEqual([
      "reintersect::calls::live::{call-1}::agenda",
      "reintersect::calls::live::{call-1}::requestThrottle",
      "reintersect::calls::live::{call-1}::doit::request-7",
      "reintersect::calls::live::{call-1}::doits",
    ]);
  });

  it("scopes the voice keys to the call and names the room buffer objects", () => {
    expect([
      callLiveSpeakersKey("call-1"),
      callLiveBufferKey("call-1"),
      callRoomBufferObjectKey({ callId: "call-1", trackSid: "TR_room", chunk: 3 }),
    ]).toStrictEqual([
      "reintersect::calls::live::{call-1}::speakers",
      "reintersect::calls::live::{call-1}::buffer",
      "voice/buffers/call-1/TR_room/3.pcm",
    ]);
  });

  it("names the eval spool per call and round-trips an identity through its object key", () => {
    const chunk = {
      callId: "call-1",
      participantIdentity: "voice:participant-room:9",
      chunk: 4,
      startMs: 240_000,
      endMs: 300_020,
    };
    const key = callEvalObjectKey(chunk);

    expect(callLiveEvalKey("call-1")).toBe("reintersect::calls::live::{call-1}::eval");
    expect(key).toBe("voice/eval/call-1/voice%3Aparticipant-room%3A9/4-240000-300020.pcm");
    expect(parseCallEvalObjectKey(key)).toStrictEqual(Option.some(chunk));
    expect(
      parseCallEvalObjectKey(
        callEvalObjectKey({ ...chunk, participantIdentity: "member:m1", startMs: -40 }),
      ),
    ).toStrictEqual(Option.some({ ...chunk, participantIdentity: "member:m1", startMs: -40 }));
  });

  it("refuses keys that are not eval chunks", () => {
    expect(parseCallEvalObjectKey("voice/buffers/call-1/TR_room/3.pcm")).toStrictEqual(
      Option.none(),
    );
    expect(parseCallEvalObjectKey("voice/eval/call-1/member%3Am1/4.pcm")).toStrictEqual(
      Option.none(),
    );
    expect(parseCallEvalObjectKey("voice/eval/call-1/%E0%A4%A/4-0-60000.pcm")).toStrictEqual(
      Option.none(),
    );
  });

  it("names the listener lease per call", () => {
    expect(callListenerLeaseName("call-1")).toBe("calls:listener:call-1");
  });
});
