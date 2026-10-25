import type { VoiceModelVersion } from "@reintersect/effect/services";
import type { MatchDecision, MatchThresholds } from "@reintersect/voice";
import type { CandidatePool, SpeakerCandidates } from "#calls/live/voiceTypes";
import type { RefinedVoice, RefineResolution } from "./types.ts";
import { assignSession, decide, UNKNOWN_DECISION, VOICE_THRESHOLDS } from "@reintersect/voice";
import { Array, Effect, HashMap, Match, Option, pipe } from "effect";
import { WORKSPACE_FALLBACK_MIN_CLEAN_MS } from "#calls/live/voiceThresholds";

export interface PromoteDecisionOptions {
  readonly decision: MatchDecision;
  readonly thresholds: MatchThresholds;
}

export const promoteDecision = ({ decision, thresholds }: PromoteDecisionOptions) =>
  Match.value(decision).pipe(
    Match.withReturnType<RefineResolution>(),
    Match.when({ kind: "accept" }, ({ personId, score }) => ({
      resolution: score >= thresholds.accept + thresholds.margin ? "confirmed" : "auto",
      personId,
      confidence: score,
    })),
    Match.when({ kind: "suggest" }, ({ score }) => ({
      resolution: "pending",
      personId: null,
      confidence: score,
    })),
    Match.when({ kind: "unknown" }, () => ({
      resolution: "unknown",
      personId: null,
      confidence: null,
    })),
    Match.exhaustive,
  );

export interface IdentifiedVoice {
  readonly voice: RefinedVoice;
  readonly resolution: RefineResolution;
  readonly memberId: string | null;
  readonly pool: CandidatePool;
}

export interface IdentifyVoicesOptions {
  readonly voices: ReadonlyArray<RefinedVoice>;
  readonly candidates: SpeakerCandidates;
  readonly model: VoiceModelVersion;
  readonly excludedPersonIds: ReadonlySet<string>;
}

export const identifyVoices = Effect.fn("calls.refine.identifyVoices")(function* ({
  voices,
  candidates,
  model,
  excludedPersonIds,
}: IdentifyVoicesOptions) {
  const scoped = yield* candidates.forModel(model);

  const judged = yield* Effect.forEach(voices, (voice) =>
    Option.match(Option.fromNullable(voice.speaker.embedding), {
      onNone: () => Effect.succeed({ voice, decision: UNKNOWN_DECISION, pool: scoped }),
      onSome: (embedding) => {
        const judge = (pool: CandidatePool) =>
          decide({
            embedding,
            candidates: pool.candidates,
            thresholds: VOICE_THRESHOLDS.refine,
            excludedPersonIds,
          });
        const first = judge(scoped);
        const widening =
          first.kind !== "accept" && voice.speaker.cleanSpeechMs >= WORKSPACE_FALLBACK_MIN_CLEAN_MS;

        return Effect.if(widening, {
          onTrue: () =>
            Effect.map(candidates.widen({ model, embedding }), (pool) => ({
              voice,
              decision: judge(pool),
              pool,
            })),
          onFalse: () => Effect.succeed({ voice, decision: first, pool: scoped }),
        });
      },
    }),
  );
  const assigned = assignSession(
    Array.map(judged, ({ voice, decision }) => ({ speakerKey: voice.participantId, decision })),
  );

  yield* Effect.annotateCurrentSpan({
    "call.refine.voices": voices.length,
    "call.refine.candidates": scoped.candidates.length,
  });

  return Array.map(judged, ({ voice, pool }): IdentifiedVoice => {
    const resolution = promoteDecision({
      decision: assigned.get(voice.participantId) ?? UNKNOWN_DECISION,
      thresholds: VOICE_THRESHOLDS.refine,
    });

    return {
      voice,
      resolution,
      pool,
      memberId: pipe(
        Option.fromNullable(resolution.personId),
        Option.flatMap((personId) => HashMap.get(pool.persons, personId)),
        Option.flatMap(({ memberId }) => Option.fromNullable(memberId)),
        Option.getOrNull,
      ),
    };
  });
});
