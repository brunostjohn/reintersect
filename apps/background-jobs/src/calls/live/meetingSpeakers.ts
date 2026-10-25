import type { VoiceNumberParticipant } from "@reintersect/calls";
import type { VoiceParticipantRow } from "@reintersect/effect/calls";
import type { CallSpeakerWire } from "@reintersect/effect/schema/callLive";
import type { RoomSession } from "./types";
import type {
  CandidatePool,
  MeetingSpeakers,
  ObserveVoiceOptions,
  PersonalWords,
  SpeakerCandidates,
  SpeakerPerson,
  VoiceSlot,
} from "./voiceTypes";
import { voiceDisplayNumbers } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import {
  CALL_LIVE_SPEAKERS_TTL,
  callLiveSpeakersKey,
  resolveVoiceParticipant,
  upsertVoiceParticipant,
  voiceIdentity,
  voiceNumberName,
} from "@reintersect/effect/calls";
import { CALL_SPEAKER_TOPIC } from "@reintersect/effect/schema/callLive";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { decide, isHeldResolution, VOICE_THRESHOLDS } from "@reintersect/voice";
import { Array, Effect, Either, HashMap, Option, Order, pipe, Ref, SynchronizedRef } from "effect";
import { bestEffort } from "./fanout";
import {
  applyDecision,
  guestSpeakerWire,
  type HeldVoice,
  lockedPersonIds,
  newVoice,
  speakerName,
  speakerWire,
  type VoiceState,
  type VoiceStates,
} from "./speakerView";
import { WORKSPACE_FALLBACK_MIN_CLEAN_MS } from "./voiceThresholds";

const byVoiceIdentity = Order.mapInput(Order.string, (wire: CallSpeakerWire) => wire.voiceIdentity);

const sameWire = (left: CallSpeakerWire, right: CallSpeakerWire) =>
  left.personId === right.personId &&
  left.memberId === right.memberId &&
  left.name === right.name &&
  left.resolution === right.resolution &&
  left.confidence === right.confidence &&
  left.suggestion?.personId === right.suggestion?.personId &&
  left.suggestion?.name === right.suggestion?.name;

const heldVoiceOf = (row: VoiceParticipantRow) =>
  Option.map(
    Option.liftPredicate(row.voiceResolution, (resolution): resolution is HeldVoice["resolution"] =>
      isHeldResolution(resolution),
    ),
    (resolution): HeldVoice => ({
      resolution,
      confidence: row.voiceConfidence,
      person: Option.map(
        Option.all({
          personId: Option.fromNullable(row.personId),
          person: Option.fromNullable(row.person),
        }),
        ({ personId, person }): SpeakerPerson => ({
          personId,
          name: person.name,
          memberId: row.memberId,
        }),
      ),
    }),
  );

type DeviceVoices = HashMap.HashMap<string, ReadonlyArray<VoiceNumberParticipant>>;

interface SpeakerOfOptions {
  readonly state: VoiceState;
  readonly wire: Option.Option<CallSpeakerWire>;
  readonly devices: DeviceVoices;
}

const speakerOf = ({ state, wire, devices }: SpeakerOfOptions) => {
  const voiceNumber = pipe(
    HashMap.get(devices, state.slot.device.participantId),
    Option.flatMapNullable((voices) => voiceDisplayNumbers(voices).get(state.participantId)),
    Option.getOrElse(() => state.slot.voiceIndex + 1),
  );

  return {
    participantId: state.participantId,
    participantIdentity: state.identity,
    name: Option.match(wire, {
      onNone: () => voiceNumberName(voiceNumber),
      onSome: (known) => speakerName(known, voiceNumber),
    }),
    memberId: Option.match(wire, { onNone: () => null, onSome: ({ memberId }) => memberId }),
  };
};

export interface MeetingSpeakersOptions {
  readonly callId: string;
  readonly session: RoomSession;
  readonly candidates: SpeakerCandidates;
  readonly words: PersonalWords;
}

export const makeMeetingSpeakers = Effect.fn("calls.live.meetingSpeakers")(function* ({
  callId,
  session,
  candidates,
  words,
}: MeetingSpeakersOptions) {
  const db = yield* PrismaService;
  const redis = yield* RedisClientService;

  const states = yield* SynchronizedRef.make<VoiceStates>(HashMap.empty());
  const persons = yield* Ref.make(HashMap.empty<string, SpeakerPerson>());
  const wires = yield* Ref.make(HashMap.empty<string, CallSpeakerWire>());
  const devices = yield* SynchronizedRef.make<DeviceVoices>(HashMap.empty());

  const rememberVoice = (row: VoiceParticipantRow, deviceParticipantId: string) =>
    SynchronizedRef.updateEffect(devices, (known) =>
      Effect.map(
        Option.match(HashMap.get(known, deviceParticipantId), {
          onSome: (voices) =>
            Effect.succeed<ReadonlyArray<VoiceNumberParticipant>>(
              Array.append(
                Array.filter(voices, ({ id }) => id !== row.id),
                row,
              ),
            ),
          onNone: () =>
            db.callParticipant
              .findMany({
                where: { callId, deviceParticipantId, kind: "voice" },
                select: { id: true, deviceParticipantId: true, voiceIndex: true },
              })
              .pipe(
                Effect.catchAll((error) =>
                  Effect.logWarning("Could not load the device's voices", error).pipe(
                    Effect.as<ReadonlyArray<VoiceNumberParticipant>>([row]),
                  ),
                ),
              ),
        }),
        (voices): DeviceVoices => HashMap.set(known, deviceParticipantId, voices),
      ),
    );

  const persist = (state: VoiceState, wire: CallSpeakerWire) =>
    resolveVoiceParticipant({
      participantId: state.participantId,
      personId: wire.personId,
      resolution:
        wire.resolution === "auto" || wire.resolution === "unknown" ? wire.resolution : "pending",
      confidence: wire.confidence,
    }).pipe(
      Effect.provideService(PrismaService, db),
      Effect.map(Option.flatMap(heldVoiceOf)),
      Effect.catchAll((error) =>
        Effect.logWarning("Could not store a live voice resolution", error).pipe(
          Effect.as(Option.none<HeldVoice>()),
        ),
      ),
    );

  const adopt = (state: VoiceState, wire: CallSpeakerWire) =>
    Effect.if(Option.isSome(state.held), {
      onTrue: () => Effect.succeed(state),
      onFalse: () =>
        persist(state, wire).pipe(
          Effect.tap((held) => Effect.when(candidates.refresh, () => Option.isSome(held))),
          Effect.map((held) => (Option.isSome(held) ? { ...state, held } : state)),
        ),
    });

  const publishSpeaker = Effect.fn("calls.live.publishSpeaker")(function* (wire: CallSpeakerWire) {
    if (wire.suggestion === null) {
      return yield* session.publish({ topic: CALL_SPEAKER_TOPIC, payload: wire });
    }

    const [others, members] = Array.partitionMap(
      yield* session.remoteIdentities,
      ({ identity, kind }) => (kind === "member" ? Either.right(identity) : Either.left(identity)),
    );

    yield* Effect.when(
      session.publish({ topic: CALL_SPEAKER_TOPIC, payload: wire, destinationIdentities: members }),
      () => Array.isNonEmptyReadonlyArray(members),
    );
    yield* Effect.when(
      session.publish({
        topic: CALL_SPEAKER_TOPIC,
        payload: guestSpeakerWire(wire),
        destinationIdentities: others,
      }),
      () => Array.isNonEmptyReadonlyArray(others),
    );
  });

  const publishChanges = Effect.fn("calls.live.publishSpeakers")(function* (next: VoiceStates) {
    const names = yield* Ref.get(persons);
    const previous = yield* Ref.get(wires);

    const changed = pipe(
      Array.fromIterable(HashMap.values(next)),
      Array.filter((state) =>
        Option.match(HashMap.get(previous, state.identity), {
          onNone: () => true,
          onSome: (known) => !sameWire(known, speakerWire({ state, persons: names })),
        }),
      ),
    );

    if (!Array.isNonEmptyReadonlyArray(changed)) return next;

    const adopted = yield* Effect.forEach(changed, (state) =>
      adopt(state, speakerWire({ state, persons: names })),
    );
    const settled = Array.reduce(adopted, next, (all, state) =>
      HashMap.set(all, state.identity, state),
    );
    const computed = HashMap.map(settled, (state) => speakerWire({ state, persons: names }));
    const published = Array.filterMap(adopted, (state) => HashMap.get(computed, state.identity));

    yield* Ref.set(wires, computed);
    yield* redis
      .set(
        callLiveSpeakersKey(callId),
        Array.sort(Array.fromIterable(HashMap.values(computed)), byVoiceIdentity),
        { expire: CALL_LIVE_SPEAKERS_TTL },
      )
      .pipe(bestEffort("Could not store the live speakers"));
    yield* Effect.forEach(
      published,
      (wire) => publishSpeaker(wire).pipe(bestEffort("Could not publish a live speaker")),
      { discard: true },
    );

    return settled;
  });

  const lookup = (slot: VoiceSlot) =>
    Effect.all([SynchronizedRef.get(states), Ref.get(wires), SynchronizedRef.get(devices)]).pipe(
      Effect.map(([current, known, voices]) => {
        const identity = voiceIdentity({
          deviceParticipantId: slot.device.participantId,
          voiceIndex: slot.voiceIndex,
        });

        return Option.map(HashMap.get(current, identity), (state) =>
          speakerOf({ state, wire: HashMap.get(known, identity), devices: voices }),
        );
      }),
    );

  const voiceFor = (slot: VoiceSlot) =>
    SynchronizedRef.updateEffect(states, (current) => {
      const identity = voiceIdentity({
        deviceParticipantId: slot.device.participantId,
        voiceIndex: slot.voiceIndex,
      });

      if (HashMap.has(current, identity)) return Effect.succeed(current);

      return upsertVoiceParticipant({
        callId,
        deviceParticipantId: slot.device.participantId,
        voiceIndex: slot.voiceIndex,
      }).pipe(
        Effect.provideService(PrismaService, db),
        Effect.tap((row) => rememberVoice(row, slot.device.participantId)),
        Effect.map((row) =>
          HashMap.set(
            current,
            identity,
            newVoice({ slot, participantId: row.id, identity, held: heldVoiceOf(row) }),
          ),
        ),
        Effect.flatMap(publishChanges),
      );
    }).pipe(
      Effect.zipRight(lookup(slot)),
      Effect.catchAll((error) =>
        Effect.logWarning("Could not add a voice to the call", error).pipe(
          Effect.as(Option.none<ReturnType<typeof speakerOf>>()),
        ),
      ),
    );

  const observe = Effect.fn("calls.live.observeVoice")(function* (options: ObserveVoiceOptions) {
    const identity = voiceIdentity({
      deviceParticipantId: options.device.participantId,
      voiceIndex: options.voiceIndex,
    });

    yield* voiceFor(options);

    const snapshot = yield* SynchronizedRef.get(states);
    const before = HashMap.get(snapshot, identity);

    if (Option.isNone(before) || Option.isSome(before.value.held)) return;

    const scoped = yield* candidates.forModel(options.model);
    const speaking = yield* words.speakingNow(options.atMs);
    const judge = (searched: CandidatePool, current: VoiceStates) =>
      decide({
        embedding: options.embedding,
        candidates: searched.candidates,
        thresholds: VOICE_THRESHOLDS.live,
        excludedPersonIds: new Set([...lockedPersonIds(current, identity), ...speaking]),
      });
    const widening =
      judge(scoped, snapshot).kind !== "accept" &&
      !before.value.widened &&
      options.cleanSpeechMs >= WORKSPACE_FALLBACK_MIN_CLEAN_MS;
    const pool = widening
      ? yield* candidates.widen({ model: options.model, embedding: options.embedding })
      : scoped;

    yield* Ref.update(persons, (known) => HashMap.union(known, pool.persons));
    yield* SynchronizedRef.updateEffect(states, (current) =>
      Option.match(
        Option.filter(HashMap.get(current, identity), (state) => Option.isNone(state.held)),
        {
          onNone: () => Effect.succeed(current),
          onSome: (state) =>
            publishChanges(
              applyDecision({
                states: current,
                identity,
                decision: judge(pool, current),
                widened: state.widened || widening,
              }),
            ),
        },
      ),
    );
  }, bestEffort("Could not identify a live voice"));

  const speakers: MeetingSpeakers = { voiceFor, known: lookup, observe };

  return speakers;
});
