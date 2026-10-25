import type { MatchDecision } from "@reintersect/voice";
import type { VoiceStates } from "#calls/live/speakerView";
import type { SpeakerPerson } from "#calls/live/voiceTypes";
import { describe, expect, it } from "@effect/vitest";
import { HashMap, Option } from "effect";
import {
  applyDecision,
  lockedPersonIds,
  newVoice,
  speakerName,
  speakerWire,
} from "#calls/live/speakerView";

const DEVICE = { participantId: "participant-room", identity: "member:member-room" };

const NADIA: SpeakerPerson = { personId: "person-nadia", name: "Nadia", memberId: "member-nadia" };

const SAM: SpeakerPerson = { personId: "person-sam", name: "Sam", memberId: null };

const PERSONS = HashMap.make([NADIA.personId, NADIA], [SAM.personId, SAM]);

const voiceAt = (voiceIndex: number) => {
  const identity = `voice:${DEVICE.participantId}:${voiceIndex}`;

  return [
    identity,
    newVoice({
      slot: { device: DEVICE, voiceIndex },
      participantId: `participant-voice-${voiceIndex}`,
      identity,
      held: Option.none(),
    }),
  ] as const;
};

const ROOM: VoiceStates = HashMap.make(voiceAt(0), voiceAt(1));

const accept = (personId: string, score: number): MatchDecision => ({
  kind: "accept",
  personId,
  score,
  runnerUp: 0.2,
});

const wireOf = (states: VoiceStates, voiceIndex: number) =>
  Option.map(HashMap.get(states, `voice:${DEVICE.participantId}:${voiceIndex}`), (state) =>
    speakerWire({ state, persons: PERSONS }),
  ).pipe(Option.getOrThrow);

describe("live speaker view", () => {
  it("names a voice on its first accept and locks it after the second agreeing accept", () => {
    const once = applyDecision({
      states: ROOM,
      identity: "voice:participant-room:0",
      decision: accept(NADIA.personId, 0.71),
      widened: false,
    });
    const twice = applyDecision({
      states: once,
      identity: "voice:participant-room:0",
      decision: accept(NADIA.personId, 0.74),
      widened: false,
    });

    expect(wireOf(once, 0)).toStrictEqual({
      deviceIdentity: DEVICE.identity,
      voiceIdentity: "voice:participant-room:0",
      index: 0,
      personId: NADIA.personId,
      memberId: NADIA.memberId,
      name: "Nadia",
      resolution: "auto",
      confidence: 0.71,
      suggestion: null,
    });
    expect(HashMap.get(once, "voice:participant-room:0").pipe(Option.getOrThrow).lock.locked).toBe(
      false,
    );
    expect(
      HashMap.get(twice, "voice:participant-room:0").pipe(Option.getOrThrow).lock,
    ).toMatchObject({ locked: true, personId: NADIA.personId });
    expect(lockedPersonIds(twice, "voice:participant-room:1")).toStrictEqual(
      new Set([NADIA.personId]),
    );
    expect(lockedPersonIds(twice, "voice:participant-room:0")).toStrictEqual(new Set());
  });

  it("gives a person to one voice per meeting and turns the weaker match into a suggestion", () => {
    const first = applyDecision({
      states: ROOM,
      identity: "voice:participant-room:0",
      decision: accept(SAM.personId, 0.64),
      widened: false,
    });
    const second = applyDecision({
      states: first,
      identity: "voice:participant-room:1",
      decision: accept(SAM.personId, 0.82),
      widened: false,
    });

    expect(wireOf(second, 1)).toMatchObject({ personId: SAM.personId, resolution: "auto" });
    expect(wireOf(second, 0)).toMatchObject({
      personId: null,
      name: null,
      resolution: "pending",
      suggestion: { personId: SAM.personId, name: "Sam" },
    });
  });

  it("marks a voice unknown when nothing matched and keeps a no-match score out", () => {
    const heard = applyDecision({
      states: ROOM,
      identity: "voice:participant-room:1",
      decision: { kind: "unknown", bestScore: 0.31 },
      widened: true,
    });
    const empty = applyDecision({
      states: ROOM,
      identity: "voice:participant-room:1",
      decision: { kind: "unknown", bestScore: -1 },
      widened: false,
    });

    expect(wireOf(heard, 1)).toMatchObject({ resolution: "unknown", confidence: 0.31 });
    expect(HashMap.get(heard, "voice:participant-room:1").pipe(Option.getOrThrow).widened).toBe(
      true,
    );
    expect(wireOf(empty, 1)).toMatchObject({ resolution: "unknown", confidence: null });
    expect(wireOf(ROOM, 0)).toMatchObject({ resolution: "pending", name: null });
    expect(speakerName(wireOf(ROOM, 1), 1)).toBe("Voice 1");
  });

  it("shows a labeled voice as the person a member chose", () => {
    const [identity, voice] = voiceAt(2);
    const labeled = HashMap.set(ROOM, identity, {
      ...voice,
      held: Option.some({
        person: Option.some(SAM),
        resolution: "labeled" as const,
        confidence: null,
      }),
    });

    expect(wireOf(labeled, 2)).toMatchObject({
      personId: SAM.personId,
      name: "Sam",
      resolution: "labeled",
    });
    expect(lockedPersonIds(labeled, "voice:participant-room:0")).toStrictEqual(
      new Set([SAM.personId]),
    );
  });
});
