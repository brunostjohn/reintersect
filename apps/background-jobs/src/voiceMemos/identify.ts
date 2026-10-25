import type { VoiceModelVersion } from "@reintersect/effect/services";
import type { MatchDecision, VoiceCandidate } from "@reintersect/voice";
import type { MemoSpeakerResolution, PlannedSpeaker, ResolvedSpeaker } from "./types.ts";
import { Voiceprints } from "@reintersect/effect/services";
import { assignSession, decide, UNKNOWN_DECISION, VOICE_THRESHOLDS } from "@reintersect/voice";
import { Array, Effect, Option, Order, pipe } from "effect";

const byMostSpeech = Order.reverse(
  Order.mapInput(Order.number, (speaker: PlannedSpeaker) => speaker.speechMs),
);

interface FromDecisionOptions {
  readonly index: number;
  readonly decision: MatchDecision;
  readonly senderPersonId: string;
}

const acceptedResolution = (personId: string, senderPersonId: string): MemoSpeakerResolution =>
  personId === senderPersonId ? "confirmed" : "auto";

const fromDecision = ({
  index,
  decision,
  senderPersonId,
}: FromDecisionOptions): ResolvedSpeaker => {
  if (decision.kind === "unknown") {
    return { index, personId: null, resolution: "unknown", confidence: null };
  }

  const resolution =
    decision.kind === "accept" ? acceptedResolution(decision.personId, senderPersonId) : "pending";

  return { index, personId: decision.personId, resolution, confidence: decision.score };
};

export interface ResolveSpeakersOptions {
  readonly speakers: ReadonlyArray<PlannedSpeaker>;
  readonly decisions: ReadonlyMap<number, MatchDecision>;
  readonly senderPersonId: string;
  readonly senderHasVoiceprints: boolean;
}

export const resolveSpeakers = ({
  speakers,
  decisions,
  senderPersonId,
  senderHasVoiceprints,
}: ResolveSpeakersOptions) => {
  const matched = Array.map(speakers, ({ index }) =>
    fromDecision({ index, decision: decisions.get(index) ?? UNKNOWN_DECISION, senderPersonId }),
  );
  const senderAccepted = Array.some(
    matched,
    ({ personId, resolution }) => personId === senderPersonId && resolution === "confirmed",
  );
  const priorApplies = !senderAccepted && (!senderHasVoiceprints || speakers.length === 1);
  const dominant = pipe(
    Array.sort(speakers, byMostSpeech),
    Array.head,
    Option.map(({ index }) => index),
    Option.filter((index) =>
      Array.some(matched, (speaker) => speaker.index === index && speaker.resolution !== "auto"),
    ),
    Option.filter(() => priorApplies),
  );

  return Option.match(dominant, {
    onNone: () => matched,
    onSome: (senderIndex) =>
      Array.map(matched, (speaker): ResolvedSpeaker => {
        if (speaker.index === senderIndex) {
          return {
            index: speaker.index,
            personId: senderPersonId,
            resolution: "confirmed",
            confidence: speaker.personId === senderPersonId ? speaker.confidence : null,
          };
        }

        if (speaker.personId === senderPersonId) {
          return { index: speaker.index, personId: null, resolution: "unknown", confidence: null };
        }

        return speaker;
      }),
  });
};

export interface IdentifySpeakersOptions {
  readonly organizationId: string;
  readonly speakers: ReadonlyArray<PlannedSpeaker>;
  readonly model: Option.Option<VoiceModelVersion>;
  readonly senderPersonId: string;
  readonly candidatePersonIds: ReadonlyArray<string>;
}

export const identifySpeakers = Effect.fn("voiceMemos.identifySpeakers")(function* ({
  organizationId,
  speakers,
  model,
  senderPersonId,
  candidatePersonIds,
}: IdentifySpeakersOptions) {
  const voiceprints = yield* Voiceprints;

  const candidates = yield* Option.match(model, {
    onNone: () => Effect.succeed(Array.empty<VoiceCandidate>()),
    onSome: (version) =>
      voiceprints.loadCandidates({
        organizationId,
        personIds: Array.dedupe([senderPersonId, ...candidatePersonIds]),
        ...version,
      }),
  });
  const inputs = Array.filterMap(speakers, ({ index, voice }) =>
    pipe(
      voice,
      Option.flatMap(({ embedding }) => Option.fromNullable(embedding)),
      Option.map((embedding) => ({
        speakerKey: `${index}`,
        decision: decide({
          embedding,
          candidates,
          thresholds: VOICE_THRESHOLDS.memo,
          excludedPersonIds: new Set<string>(),
        }),
      })),
    ),
  );
  const assigned = assignSession(inputs);
  const decisions = new Map(
    Array.filterMap(speakers, ({ index }) =>
      Option.map(
        Option.fromNullable(assigned.get(`${index}`)),
        (decision) => [index, decision] as const,
      ),
    ),
  );

  yield* Effect.annotateCurrentSpan({
    "voice_memo.speakers": speakers.length,
    "voice_memo.candidates": candidates.length,
  });

  return {
    candidates,
    resolved: resolveSpeakers({
      speakers,
      decisions,
      senderPersonId,
      senderHasVoiceprints: Array.some(
        candidates,
        ({ personId, samples }) => personId === senderPersonId && samples.length > 0,
      ),
    }),
  };
});
