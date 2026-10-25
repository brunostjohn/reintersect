import type { MatchDecision } from "@reintersect/voice";
import type { PlannedSpeaker } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { resolveSpeakers } from "./identify.ts";

const SENDER = "person-sender";

const SAM = "person-sam";

const speaker = (index: number, speechMs: number): PlannedSpeaker => ({
  index,
  speechMs,
  voice: Option.none(),
});

const accept = (personId: string, score = 0.8): MatchDecision => ({
  kind: "accept",
  personId,
  score,
  runnerUp: 0.2,
});

const suggest = (personId: string, score = 0.55): MatchDecision => ({
  kind: "suggest",
  personId,
  score,
  runnerUp: 0.2,
});

describe("resolveSpeakers", () => {
  it("keeps accepted matches as auto and suggestions as pending", () => {
    expect(
      resolveSpeakers({
        speakers: [speaker(0, 9000), speaker(1, 3000)],
        decisions: new Map([
          [0, accept(SAM)],
          [1, suggest(SENDER)],
        ]),
        senderPersonId: SENDER,
        senderHasVoiceprints: true,
      }),
    ).toEqual([
      { index: 0, personId: SAM, resolution: "auto", confidence: 0.8 },
      { index: 1, personId: SENDER, resolution: "pending", confidence: 0.55 },
    ]);
  });

  it("confirms a voice that matched the sender, so their own memo never reads as probable", () => {
    expect(
      resolveSpeakers({
        speakers: [speaker(0, 9000), speaker(1, 6000), speaker(2, 4000)],
        decisions: new Map([
          [0, accept(SENDER)],
          [1, accept(SAM)],
          [2, suggest(SAM)],
        ]),
        senderPersonId: SENDER,
        senderHasVoiceprints: true,
      }),
    ).toEqual([
      { index: 0, personId: SENDER, resolution: "confirmed", confidence: 0.8 },
      { index: 1, personId: SAM, resolution: "auto", confidence: 0.8 },
      { index: 2, personId: SAM, resolution: "pending", confidence: 0.55 },
    ]);
  });

  it("confirms the sender as the main voice when the sender has no voiceprints yet", () => {
    expect(
      resolveSpeakers({
        speakers: [speaker(0, 2000), speaker(1, 9000)],
        decisions: new Map(),
        senderPersonId: SENDER,
        senderHasVoiceprints: false,
      }),
    ).toEqual([
      { index: 0, personId: null, resolution: "unknown", confidence: null },
      { index: 1, personId: SENDER, resolution: "confirmed", confidence: null },
    ]);
  });

  it("confirms the only voice as the sender even when the sender has voiceprints", () => {
    expect(
      resolveSpeakers({
        speakers: [speaker(0, 4000)],
        decisions: new Map([[0, suggest(SENDER)]]),
        senderPersonId: SENDER,
        senderHasVoiceprints: true,
      }),
    ).toEqual([{ index: 0, personId: SENDER, resolution: "confirmed", confidence: 0.55 }]);
  });

  it("leaves a confident match for someone else alone", () => {
    expect(
      resolveSpeakers({
        speakers: [speaker(0, 4000)],
        decisions: new Map([[0, accept(SAM)]]),
        senderPersonId: SENDER,
        senderHasVoiceprints: false,
      }),
    ).toEqual([{ index: 0, personId: SAM, resolution: "auto", confidence: 0.8 }]);
  });

  it("drops a weaker guess at the sender on another voice once the sender is placed", () => {
    expect(
      resolveSpeakers({
        speakers: [speaker(0, 9000), speaker(1, 3000)],
        decisions: new Map([[1, suggest(SENDER)]]),
        senderPersonId: SENDER,
        senderHasVoiceprints: false,
      }),
    ).toEqual([
      { index: 0, personId: SENDER, resolution: "confirmed", confidence: null },
      { index: 1, personId: null, resolution: "unknown", confidence: null },
    ]);
  });

  it("does not guess the sender when they have voiceprints and none of several voices match", () => {
    expect(
      resolveSpeakers({
        speakers: [speaker(0, 9000), speaker(1, 3000)],
        decisions: new Map(),
        senderPersonId: SENDER,
        senderHasVoiceprints: true,
      }),
    ).toEqual([
      { index: 0, personId: null, resolution: "unknown", confidence: null },
      { index: 1, personId: null, resolution: "unknown", confidence: null },
    ]);
  });
});
