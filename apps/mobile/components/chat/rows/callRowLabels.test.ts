/// <reference types="jest" />

import { m } from "@reintersect/copy/messages";
import {
  callBackLabel,
  callCardJoinable,
  callCardStatusText,
  callEventStatusText,
  callEventTitle,
  callEventUnanswered,
} from "./callRowLabels";

const ENDED = {
  status: "ended" as const,
  nobodyJoined: false,
  scheduledFor: null,
  durationSeconds: 600,
};

describe("callCardStatusText", () => {
  it.each([
    {
      name: "live",
      card: { ...ENDED, status: "live" as const },
      text: m.circle_chat_stream_call_live(),
    },
    {
      name: "nobody joined",
      card: { ...ENDED, status: "cancelled" as const, nobodyJoined: true },
      text: m.circle_chat_stream_call_nobody_joined(),
    },
    {
      name: "cancelled",
      card: { ...ENDED, status: "cancelled" as const },
      text: m.circle_chat_stream_call_cancelled(),
    },
    {
      name: "started but nobody in yet",
      card: { ...ENDED, status: "scheduled" as const, durationSeconds: null },
      text: m.circle_chat_stream_call_waiting(),
    },
    {
      name: "ended with a length",
      card: ENDED,
      text: m.circle_chat_stream_call_ended({ count: 10 }),
    },
    {
      name: "ended under a minute as one minute",
      card: { ...ENDED, durationSeconds: 12 },
      text: m.circle_chat_stream_call_ended({ count: 1 }),
    },
    {
      name: "ended without a length",
      card: { ...ENDED, durationSeconds: null },
      text: m.circle_chat_stream_call_ended_short(),
    },
  ])("reads $name", ({ card, text }) => {
    expect(callCardStatusText(card)).toBe(text);
  });

  it("names the scheduled time", () => {
    const text = callCardStatusText({
      ...ENDED,
      status: "scheduled",
      scheduledFor: Date.parse("2026-10-14T15:00:00.000Z"),
    });

    expect(text.startsWith(m.circle_chat_stream_call_scheduled({ time: "" }).trim())).toBe(true);
  });
});

describe("callCardJoinable", () => {
  it("joins live and scheduled calls only", () => {
    expect(callCardJoinable({ status: "live" })).toBe(true);
    expect(callCardJoinable({ status: "scheduled" })).toBe(true);
    expect(callCardJoinable({ status: "ended" })).toBe(false);
    expect(callCardJoinable({ status: "cancelled" })).toBe(false);
  });
});

describe("call event labels", () => {
  it("titles each call event like the web", () => {
    expect(callEventTitle({ state: "recap", caller: false })).toBe(m.dms_chat_call_recap());
    expect(callEventTitle({ state: "declined", caller: false })).toBe(
      m.calls_dm_row_declined_callee(),
    );
    expect(callEventTitle({ state: "missed", caller: true })).toBe(m.calls_dm_no_answer());
    expect(callEventTitle({ state: "missed", caller: false })).toBe(m.calls_dm_ring_missed());
    expect(callEventTitle({ state: "live", caller: false })).toBe(
      m.circle_chat_stream_call_untitled({ noun: "call" }),
    );
  });

  it("reads the status line for ringing, live and ended calls", () => {
    expect(callEventStatusText({ state: "ringing", minutes: null })).toBe(
      m.dms_chat_call_ringing(),
    );
    expect(callEventStatusText({ state: "live", minutes: null })).toBe(
      m.circle_chat_stream_call_live(),
    );
    expect(callEventStatusText({ state: "ended", minutes: 4 })).toBe(
      m.circle_chat_stream_call_ended({ count: 4 }),
    );
    expect(callEventStatusText({ state: "ended", minutes: null })).toBe(
      m.circle_chat_stream_call_ended_short(),
    );
  });

  it("treats missed and declined calls as unanswered", () => {
    expect(callEventUnanswered("missed")).toBe(true);
    expect(callEventUnanswered("declined")).toBe(true);
    expect(callEventUnanswered("ended")).toBe(false);
  });

  it("calls back as the callee and again as the caller", () => {
    expect(callBackLabel(false)).toBe(m.calls_dm_ring_call_back());
    expect(callBackLabel(true)).toBe(m.calls_dm_call_again());
  });
});
