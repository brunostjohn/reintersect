import type { TranscriptWord } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { DEDUPE_TOLERANCE_MS } from "#constants";
import { isEchoOfPersonalTrack } from "./dedupe.ts";

const personal = (text: string, startMs: number): ReadonlyArray<TranscriptWord> =>
  text.split(" ").map((token, index) => ({
    startMs: startMs + index * 300,
    endMs: startMs + index * 300 + 250,
    text: token,
    confidence: 0.9,
  }));

const ROOM = { startMs: 1000, endMs: 3000 };

describe("isEchoOfPersonalTrack", () => {
  it("flags room speech that repeats the personal track at the same time", () => {
    expect(
      isEchoOfPersonalTrack({
        ...ROOM,
        text: "We should ship on Friday.",
        personalWords: personal("We should ship on Friday.", 1000),
      }),
    ).toBe(true);
  });

  it("ignores case and punctuation", () => {
    expect(
      isEchoOfPersonalTrack({
        ...ROOM,
        text: "we SHOULD ship, on friday",
        personalWords: personal("We should ship on Friday.", 1000),
      }),
    ).toBe(true);
  });

  it("needs personal words inside the tolerance window on either side", () => {
    const echo = (startMs: number) =>
      isEchoOfPersonalTrack({
        ...ROOM,
        text: "Shipping.",
        personalWords: personal("shipping", startMs),
      });

    expect(echo(ROOM.endMs + DEDUPE_TOLERANCE_MS - 100)).toBe(true);
    expect(echo(ROOM.endMs + DEDUPE_TOLERANCE_MS + 100)).toBe(false);
    expect(echo(ROOM.startMs - DEDUPE_TOLERANCE_MS - 200)).toBe(true);
    expect(echo(ROOM.startMs - DEDUPE_TOLERANCE_MS - 300)).toBe(false);
  });

  it("compares only the personal words inside the window", () => {
    expect(
      isEchoOfPersonalTrack({
        ...ROOM,
        text: "We should ship on Friday.",
        personalWords: personal(
          "We should ship on Friday.",
          ROOM.endMs + DEDUPE_TOLERANCE_MS - 100,
        ),
      }),
    ).toBe(false);
  });

  it("honours a custom tolerance", () => {
    expect(
      isEchoOfPersonalTrack({
        ...ROOM,
        text: "ship it",
        personalWords: personal("ship it", ROOM.endMs + 400),
        toleranceMs: 200,
      }),
    ).toBe(false);
  });

  it("counts a room run with exactly half its words on the personal track as an echo", () => {
    expect(
      isEchoOfPersonalTrack({
        ...ROOM,
        text: "ship the deck now",
        personalWords: personal("ship the plan", 1000),
      }),
    ).toBe(true);
    expect(
      isEchoOfPersonalTrack({
        ...ROOM,
        text: "ship a new deck",
        personalWords: personal("ship the plan", 1000),
      }),
    ).toBe(false);
  });

  it("flags a short room run inside continuous personal speech", () => {
    const continuous = personal(
      "so I think we should ship the pricing page on Friday and then look at the onboarding flow next week",
      0,
    );

    expect(
      isEchoOfPersonalTrack({
        startMs: 2400,
        endMs: 4200,
        text: "ship the pricing page on Friday",
        personalWords: continuous,
      }),
    ).toBe(true);
    expect(
      isEchoOfPersonalTrack({
        startMs: 2400,
        endMs: 4200,
        text: "can you hear me okay",
        personalWords: continuous,
      }),
    ).toBe(false);
  });

  it("keeps different speech at the same time", () => {
    expect(
      isEchoOfPersonalTrack({
        ...ROOM,
        text: "Can you hear me now",
        personalWords: personal("the budget is fine", 1000),
      }),
    ).toBe(false);
  });

  it("keeps speech when the personal track is silent or the text is empty", () => {
    expect(isEchoOfPersonalTrack({ ...ROOM, text: "ship it", personalWords: [] })).toBe(false);

    expect(
      isEchoOfPersonalTrack({ ...ROOM, text: "", personalWords: personal("ship it", 1000) }),
    ).toBe(false);
  });
});
