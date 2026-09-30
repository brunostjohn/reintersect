import type { CallRecapChatMessageRow } from "@reintersect/zero";
import { RECAP_PEOPLE, recapCallFixture } from "@reintersect/recap-svelte/fixtures";
import { describe, expect, it } from "vitest";
import {
  recapChatMessage,
  recapOffRecordGaps,
  recapTranscriptVersion,
  summaryCiteSeqs,
} from "./recapRows";

const PEOPLE = new Map(RECAP_PEOPLE.map((person) => [person.id, person] as const));

const reaction = (id: string, emoji: string, participantId: string) => ({
  id,
  callId: "call-1",
  messageId: "message-1",
  participantId,
  emoji,
  createdAt: 1,
});

const chatRow = (overrides: Partial<CallRecapChatMessageRow> = {}): CallRecapChatMessageRow => ({
  id: "message-1",
  callId: "call-1",
  participantId: "sam",
  body: JSON.stringify({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Doc link is up." }] }],
  }),
  createdAt: 1000,
  reactions: [],
  ...overrides,
});

describe("summaryCiteSeqs", () => {
  it("collects every cited segment once, in seq order", () => {
    expect(summaryCiteSeqs(recapCallFixture().summary)).toStrictEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it("has nothing to cite without a summary", () => {
    expect(summaryCiteSeqs(null)).toStrictEqual([]);
  });
});

describe("recapTranscriptVersion", () => {
  it("serves the version the summary was written for, or the live one", () => {
    expect(recapTranscriptVersion({ summaryTranscriptVersion: 0, transcriptVersion: 1 })).toBe(0);
    expect(recapTranscriptVersion({ summaryTranscriptVersion: null, transcriptVersion: 1 })).toBe(
      1,
    );
  });
});

describe("recapChatMessage", () => {
  it("names the sender, decodes the body and counts whole-message reactions", () => {
    const message = recapChatMessage(
      chatRow({
        reactions: [
          reaction("r1", "👍", "ada"),
          reaction("r2", "🎉", "priya"),
          reaction("r3", "👍", "priya"),
        ],
      }),
      PEOPLE,
    );

    expect(message.name).toBe("Sam Okafor");
    expect(message.text).toBe("Doc link is up.\n");
    expect(message.reactions).toStrictEqual([
      { emoji: "👍", count: 2, identities: ["ada", "priya"] },
      { emoji: "🎉", count: 1, identities: ["priya"] },
    ]);
  });

  it("falls back to someone and an empty body when the row cannot be read", () => {
    const message = recapChatMessage(chatRow({ participantId: "gone", body: "not json" }), PEOPLE);

    expect(message.name).toBe("Someone");
    expect(message.body).toStrictEqual({ type: "doc", content: [] });
  });
});

describe("recapOffRecordGaps", () => {
  it("places each period on the transcript's timeline and closes an open one at the call's end", () => {
    expect(
      recapOffRecordGaps({
        timelineOriginMs: 1_000_000,
        startedAt: 1_000_500,
        endedAt: 1_900_000,
        offRecordPeriods: [
          { startedAt: 1_240_000, endedAt: 1_600_000 },
          { startedAt: 1_800_000, endedAt: null },
        ],
      }),
    ).toStrictEqual([
      { startMs: 240_000, endMs: 600_000 },
      { startMs: 800_000, endMs: 900_000 },
    ]);
  });

  it("falls back to the start of the call and leaves a still-open period open", () => {
    expect(
      recapOffRecordGaps({
        timelineOriginMs: null,
        startedAt: 2_000_000,
        endedAt: null,
        offRecordPeriods: [{ startedAt: 2_060_000, endedAt: null }],
      }),
    ).toStrictEqual([{ startMs: 60_000, endMs: null }]);
  });
});
