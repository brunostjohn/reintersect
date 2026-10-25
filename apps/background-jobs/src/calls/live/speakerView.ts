import type { CallSpeakerWire, CallVoiceResolution } from "@reintersect/effect/schema/callLive";
import type { MatchDecision, SpeakerLock } from "@reintersect/voice";
import type { SpeakerPerson, VoiceSlot } from "./voiceTypes";
import { voiceNumberName } from "@reintersect/effect/calls";
import { advanceLock, assignSession, INITIAL_LOCK, NO_MATCH_SCORE } from "@reintersect/voice";
import { Array, HashMap, Match, Option, pipe } from "effect";

export interface HeldVoice {
  readonly person: Option.Option<SpeakerPerson>;
  readonly resolution: Extract<CallVoiceResolution, "confirmed" | "labeled">;
  readonly confidence: number | null;
}

export interface VoiceState {
  readonly slot: VoiceSlot;
  readonly participantId: string;
  readonly identity: string;
  readonly lock: SpeakerLock;
  readonly decision: Option.Option<MatchDecision>;
  readonly held: Option.Option<HeldVoice>;
  readonly widened: boolean;
}

export type VoiceStates = HashMap.HashMap<string, VoiceState>;

export interface NewVoiceOptions {
  readonly slot: VoiceSlot;
  readonly participantId: string;
  readonly identity: string;
  readonly held: Option.Option<HeldVoice>;
}

export const newVoice = ({ slot, participantId, identity, held }: NewVoiceOptions) =>
  ({
    slot,
    participantId,
    identity,
    lock: INITIAL_LOCK,
    decision: Option.none<MatchDecision>(),
    held,
    widened: false,
  }) satisfies VoiceState;

export const lockedPersonIds = (states: VoiceStates, except: string) =>
  new Set(
    pipe(
      Array.fromIterable(HashMap.values(states)),
      Array.filter((state) => state.identity !== except),
      Array.filterMap((state) =>
        Option.match(state.held, {
          onSome: ({ person }) => Option.map(person, ({ personId }) => personId),
          onNone: () =>
            state.lock.locked ? Option.fromNullable(state.lock.personId) : Option.none(),
        }),
      ),
    ),
  );

export interface ApplyDecisionOptions {
  readonly states: VoiceStates;
  readonly identity: string;
  readonly decision: MatchDecision;
  readonly widened: boolean;
}

export const applyDecision = ({ states, identity, decision, widened }: ApplyDecisionOptions) => {
  const contenders = pipe(
    Array.fromIterable(HashMap.values(states)),
    Array.filter((state) => Option.isNone(state.held)),
    Array.filterMap((state) =>
      state.identity === identity
        ? Option.some({ speakerKey: identity, decision })
        : Option.map(state.decision, (latest) => ({
            speakerKey: state.identity,
            decision: latest,
          })),
    ),
  );
  const assigned = assignSession(contenders);

  return HashMap.map(states, (state) => {
    const settled = Option.fromNullable(assigned.get(state.identity));

    if (state.identity !== identity) {
      return Option.match(settled, {
        onNone: () => state,
        onSome: (reassigned) => ({ ...state, decision: Option.some(reassigned) }),
      });
    }

    const next = Option.getOrElse(settled, () => decision);

    return { ...state, decision: Option.some(next), lock: advanceLock(state.lock, next), widened };
  });
};

const scoreOf = (decision: MatchDecision) =>
  decision.kind === "unknown" ? decision.bestScore : decision.score;

const confidenceOf = (decision: Option.Option<MatchDecision>) =>
  pipe(
    decision,
    Option.map(scoreOf),
    Option.filter((score) => score > NO_MATCH_SCORE),
    Option.getOrNull,
  );

interface ShownVoice {
  readonly person: Option.Option<SpeakerPerson>;
  readonly resolution: CallVoiceResolution;
  readonly suggestion: Option.Option<SpeakerPerson>;
}

const PENDING: ShownVoice = {
  person: Option.none(),
  resolution: "pending",
  suggestion: Option.none(),
};

const shownVoice = (state: VoiceState, persons: HashMap.HashMap<string, SpeakerPerson>) => {
  const personOf = (personId: string | null) =>
    Option.flatMap(Option.fromNullable(personId), (id) => HashMap.get(persons, id));

  if (state.lock.locked) {
    return {
      ...PENDING,
      person: personOf(state.lock.personId),
      resolution: "auto",
    } satisfies ShownVoice;
  }

  return Option.match(state.decision, {
    onNone: () => PENDING,
    onSome: Match.type<MatchDecision>().pipe(
      Match.discriminatorsExhaustive("kind")({
        accept: ({ personId }): ShownVoice => ({
          ...PENDING,
          person: personOf(personId),
          resolution: "auto",
        }),
        suggest: ({ personId }): ShownVoice => ({ ...PENDING, suggestion: personOf(personId) }),
        unknown: (): ShownVoice => ({ ...PENDING, resolution: "unknown" }),
      }),
    ),
  });
};

export interface SpeakerWireOptions {
  readonly state: VoiceState;
  readonly persons: HashMap.HashMap<string, SpeakerPerson>;
}

export const speakerWire = ({ state, persons }: SpeakerWireOptions) => {
  const shown = Option.match(state.held, {
    onNone: () => ({ ...shownVoice(state, persons), confidence: confidenceOf(state.decision) }),
    onSome: ({ person, resolution, confidence }) => ({
      person,
      resolution,
      suggestion: Option.none<SpeakerPerson>(),
      confidence,
    }),
  });

  return {
    deviceIdentity: state.slot.device.identity,
    voiceIdentity: state.identity,
    index: state.slot.voiceIndex,
    personId: Option.match(shown.person, {
      onNone: () => null,
      onSome: ({ personId }) => personId,
    }),
    memberId: Option.match(shown.person, {
      onNone: () => null,
      onSome: ({ memberId }) => memberId,
    }),
    name: Option.match(shown.person, { onNone: () => null, onSome: ({ name }) => name }),
    resolution: shown.resolution,
    confidence: shown.confidence,
    suggestion: Option.match(shown.suggestion, {
      onNone: () => null,
      onSome: ({ personId, name }) => ({ personId, name }),
    }),
  } satisfies CallSpeakerWire;
};

export const speakerName = (wire: CallSpeakerWire, voiceNumber: number) =>
  wire.name ?? voiceNumberName(voiceNumber);

export const guestSpeakerWire = (wire: CallSpeakerWire): CallSpeakerWire => ({
  ...wire,
  suggestion: null,
});
