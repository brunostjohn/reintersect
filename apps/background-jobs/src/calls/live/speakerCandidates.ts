import type { VoiceModelVersion } from "@reintersect/effect/services";
import type {
  CandidatePool,
  SpeakerCandidates,
  SpeakerPerson,
  WidenCandidatesOptions,
} from "./voiceTypes";
import { PrismaService } from "@reintersect/database";
import { modelKey, Voiceprints } from "@reintersect/effect/services";
import { Array, Effect, HashMap, Option, pipe, SynchronizedRef } from "effect";
import { SCOPED_PERSONS_MAX, WORKSPACE_FALLBACK_LIMIT } from "./voiceThresholds";

const PERSON_SELECT = { id: true, name: true, memberId: true } as const;

interface PersonRow {
  readonly id: string;
  readonly name: string;
  readonly memberId: string | null;
}

const toPerson = ({ id, name, memberId }: PersonRow) =>
  [id, { personId: id, name, memberId } satisfies SpeakerPerson] as const;

const presentIds = (ids: ReadonlyArray<string | null>) =>
  Array.dedupe(Array.filterMap(ids, Option.fromNullable));

export interface SpeakerCandidatesOptions {
  readonly callId: string;
  readonly organizationId: string;
  readonly teamId: Option.Option<string>;
}

const loadScopedPersons = Effect.fn("calls.live.scopedPersons")(function* ({
  callId,
  organizationId,
  teamId,
}: SpeakerCandidatesOptions) {
  const db = yield* PrismaService;

  const call = yield* db.call.findUnique({
    where: { id: callId },
    select: {
      participants: {
        where: { kind: { not: "voice" } },
        select: { memberId: true, personId: true },
      },
      invites: { where: { cancelledAt: null }, select: { email: true } },
    },
  });
  const circle = yield* Effect.transposeMapOption(teamId, (circleId) =>
    Effect.all({
      members: db.teamMember.findMany({
        where: { teamId: circleId, disabled: false, member: { deactivated: false } },
        select: { memberId: true },
        take: SCOPED_PERSONS_MAX,
      }),
      heard: db.callParticipant.findMany({
        where: { personId: { not: null }, call: { teamId: circleId } },
        select: { personId: true },
        distinct: ["personId"],
        take: SCOPED_PERSONS_MAX,
      }),
      memos: db.voiceMemoSpeaker.findMany({
        where: { personId: { not: null }, memo: { teamId: circleId } },
        select: { personId: true },
        distinct: ["personId"],
        take: SCOPED_PERSONS_MAX,
      }),
    }),
  );
  const participants = call?.participants ?? [];
  const memberIds = presentIds([
    ...Array.map(participants, ({ memberId }) => memberId),
    ...Option.match(circle, {
      onNone: () => [],
      onSome: ({ members }) => Array.map(members, ({ memberId }) => memberId),
    }),
  ]);
  const personIds = presentIds([
    ...Array.map(participants, ({ personId }) => personId),
    ...Option.match(circle, {
      onNone: () => [],
      onSome: ({ heard, memos }) => Array.map([...heard, ...memos], ({ personId }) => personId),
    }),
  ]);
  const emails = Array.map(call?.invites ?? [], ({ email }) => email.toLowerCase());

  const persons = yield* db.person.findMany({
    where: {
      organizationId,
      mergedIntoId: null,
      OR: [{ memberId: { in: memberIds } }, { id: { in: personIds } }, { email: { in: emails } }],
    },
    select: PERSON_SELECT,
    take: SCOPED_PERSONS_MAX,
  });

  return HashMap.fromIterable(Array.map(persons, toPerson));
});

interface PoolForOptions {
  readonly persons: HashMap.HashMap<string, SpeakerPerson>;
  readonly model: VoiceModelVersion;
}

export const makeSpeakerCandidates = Effect.fn("calls.live.speakerCandidates")(function* (
  options: SpeakerCandidatesOptions,
) {
  const db = yield* PrismaService;
  const voiceprints = yield* Voiceprints;

  const pools = yield* SynchronizedRef.make(HashMap.empty<string, CandidatePool>());

  const poolFor = ({ persons, model }: PoolForOptions) =>
    voiceprints
      .loadCandidates({
        organizationId: options.organizationId,
        personIds: Array.fromIterable(HashMap.keys(persons)),
        ...model,
      })
      .pipe(Effect.map((candidates): CandidatePool => ({ persons, candidates })));

  const emptyPool: CandidatePool = { persons: HashMap.empty(), candidates: [] };

  const forModel = (model: VoiceModelVersion) =>
    SynchronizedRef.modifyEffect(pools, (cached) =>
      Option.match(HashMap.get(cached, modelKey(model)), {
        onSome: (pool) => Effect.succeed([pool, cached] as const),
        onNone: () =>
          loadScopedPersons(options).pipe(
            Effect.provideService(PrismaService, db),
            Effect.flatMap((persons) => poolFor({ persons, model })),
            Effect.map((pool) => [pool, HashMap.set(cached, modelKey(model), pool)] as const),
          ),
      }),
    ).pipe(
      Effect.catchAll((error) =>
        Effect.logWarning("Could not load the meeting's voice candidates", error).pipe(
          Effect.as(emptyPool),
        ),
      ),
    );

  const widen = Effect.fn("calls.live.widenCandidates")(
    function* ({ model, embedding }: WidenCandidatesOptions) {
      const scoped = yield* forModel(model);
      const matches = yield* voiceprints.searchWorkspace({
        organizationId: options.organizationId,
        embedding,
        limit: WORKSPACE_FALLBACK_LIMIT,
        ...model,
      });
      const fresh = pipe(
        Array.map(matches, ({ personId }) => personId),
        Array.dedupe,
        Array.filter((personId) => !HashMap.has(scoped.persons, personId)),
      );

      if (!Array.isNonEmptyReadonlyArray(fresh)) return scoped;

      const found = yield* db.person.findMany({
        where: { organizationId: options.organizationId, mergedIntoId: null, id: { in: fresh } },
        select: PERSON_SELECT,
      });
      const added = yield* poolFor({
        persons: HashMap.fromIterable(Array.map(found, toPerson)),
        model,
      });
      const widened: CandidatePool = {
        persons: HashMap.union(scoped.persons, added.persons),
        candidates: [...scoped.candidates, ...added.candidates],
      };

      yield* SynchronizedRef.update(pools, HashMap.set(modelKey(model), widened));

      return widened;
    },
    (effect, { model }) =>
      effect.pipe(
        Effect.catchAll((error) =>
          Effect.logWarning("Could not widen the voice search to the workspace", error).pipe(
            Effect.zipRight(forModel(model)),
          ),
        ),
      ),
  );

  const speakerCandidates: SpeakerCandidates = {
    forModel,
    widen,
    refresh: SynchronizedRef.set(pools, HashMap.empty()),
  };

  return speakerCandidates;
});
