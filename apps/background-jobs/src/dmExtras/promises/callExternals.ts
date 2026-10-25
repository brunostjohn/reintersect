import type { CallSummary } from "@reintersect/calls";
import type { Prisma } from "@reintersect/database";
import { CallSummarySchema, resolveSummaryHandles } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option, Order, pipe, Schema } from "effect";
import { dueAtOf } from "#memory/callMirrorProvenance";
import { probableCredit } from "./probable.ts";

export const EXTERNAL_PROMISE_QUOTE_MAX_CHARS = 280;

const CITE_PATTERN = /^s(\d+)$/;

const PARTICIPANT_SELECT = {
  id: true,
  kind: true,
  memberId: true,
  personId: true,
  firstJoinedAt: true,
  createdAt: true,
  voiceResolution: true,
  person: { select: { kind: true, mergedIntoId: true, memberId: true } },
} satisfies Prisma.CallParticipantSelect;

type CallPerson = Prisma.CallParticipantGetPayload<{ select: typeof PARTICIPANT_SELECT }>;

interface CallLine {
  readonly seq: number;
  readonly participantId: string;
  readonly text: string;
}

export const externalPersonOf = (
  participant: Pick<CallPerson, "memberId" | "personId" | "person">,
) =>
  pipe(
    Option.fromNullable(participant.person),
    Option.filter(({ kind }) => kind === "external" && participant.memberId === null),
    Option.flatMap(({ mergedIntoId }) =>
      Option.orElse(Option.fromNullable(mergedIntoId), () =>
        Option.fromNullable(participant.personId),
      ),
    ),
  );

export const externalPersonIds = (participants: ReadonlyArray<CallPerson>) =>
  Array.dedupe(Array.filterMap(participants, externalPersonOf));

const firstCitedSeq = (cites: ReadonlyArray<string>) =>
  Array.findFirst(cites, (cite) =>
    Option.map(Option.fromNullable(CITE_PATTERN.exec(cite)?.[1]), Number),
  );

const bySeq = Order.mapInput(Order.number, ({ seq }: CallLine) => seq);

export interface CallPersonPromisesOptions {
  readonly callId: string;
  readonly organizerId: string;
  readonly summary: CallSummary;
  readonly participants: ReadonlyArray<CallPerson>;
  readonly lines: ReadonlyArray<CallLine>;
}

export const callPersonPromises = ({
  callId,
  organizerId,
  summary,
  participants,
  lines,
}: CallPersonPromisesOptions) => {
  const handles = resolveSummaryHandles({
    participants: Array.map(participants, (participant) => ({
      ...participant,
      personMemberId: participant.person?.memberId ?? null,
    })),
    speakerIds: new Set(Array.map(lines, ({ participantId }) => participantId)),
    stored: summary.handles,
  });
  const personByHandle = HashMap.fromIterable(
    Array.filterMap(participants, (participant) =>
      Option.all([Option.fromNullable(handles.get(participant.id)), externalPersonOf(participant)]),
    ),
  );
  const memberOf = HashMap.fromIterable(
    Array.filterMap(participants, ({ id, memberId }) =>
      Option.map(Option.fromNullable(memberId), (member) => [id, member] as const),
    ),
  );
  const ordered = Array.sort(lines, bySeq);
  const lineAt = (seq: number) => Array.findFirst(ordered, (line) => line.seq === seq);
  const madeTo = (seq: number) =>
    pipe(
      Array.filter(ordered, (line) => line.seq < seq),
      Array.findLast(({ participantId }) => HashMap.has(memberOf, participantId)),
      Option.flatMap(({ participantId }) => HashMap.get(memberOf, participantId)),
      Option.getOrElse(() => organizerId),
    );

  return Array.filterMap(summary.nextSteps, (step) =>
    Option.all({
      personId: Option.flatMap(Option.fromNullable(step.owner), (owner) =>
        HashMap.get(personByHandle, owner),
      ),
      seq: firstCitedSeq(step.cites),
    }).pipe(
      Option.map(({ personId, seq }) => ({
        personId,
        probable: probableCredit({
          credited: Array.filter(participants, (participant) =>
            Option.contains(externalPersonOf(participant), personId),
          ),
          citedSpeakerId: Option.map(lineAt(seq), ({ participantId }) => participantId),
        }),
        text: step.text,
        dueAt: dueAtOf(step.due),
        owedToMemberId: madeTo(seq),
        quote: Option.getOrNull(
          Option.map(lineAt(seq), ({ text }) =>
            text.trim().slice(0, EXTERNAL_PROMISE_QUOTE_MAX_CHARS),
          ),
        ),
        sourceKey: `call:${callId}:${seq}`,
      })),
    ),
  );
};

export interface RecordCallPersonPromisesOptions {
  readonly callId: string;
  readonly transcriptVersion: number;
}

export const recordCallPersonPromises = Effect.fn("dmExtras.promises.callPersons")(function* ({
  callId,
  transcriptVersion,
}: RecordCallPersonPromisesOptions) {
  const db = yield* PrismaService;

  const call = yield* db.call.findUnique({
    where: { id: callId },
    select: {
      organizationId: true,
      teamId: true,
      postId: true,
      createdById: true,
      summary: true,
      summaryTranscriptVersion: true,
      participants: { select: PARTICIPANT_SELECT },
    },
  });
  const summary = pipe(
    Option.fromNullable(call),
    Option.filter(({ summaryTranscriptVersion }) => summaryTranscriptVersion === transcriptVersion),
    Option.flatMap(({ summary: stored }) => Schema.decodeUnknownOption(CallSummarySchema)(stored)),
  );

  if (call === null || Option.isNone(summary)) return 0;
  if (!Array.isNonEmptyReadonlyArray(externalPersonIds(call.participants))) return 0;

  const lines = yield* db.callTranscriptSegment.findMany({
    where: { callId, transcriptVersion },
    orderBy: { seq: "asc" },
    select: { seq: true, participantId: true, text: true },
  });
  const promises = callPersonPromises({
    callId,
    organizerId: call.createdById,
    summary: summary.value,
    participants: call.participants,
    lines,
  });

  if (!Array.isNonEmptyReadonlyArray(promises)) return 0;

  const created = yield* db.personPromise.createMany({
    data: Array.map(promises, (promise) => ({
      ...promise,
      organizationId: call.organizationId,
      teamId: call.teamId,
      postId: call.postId,
      source: "call" as const,
      callId,
    })),
    skipDuplicates: true,
  });

  yield* Effect.annotateCurrentSpan({ "call.id": callId, "call.person_promises": created.count });

  return created.count;
});

const SPEAKER_SELECT = {
  ...PARTICIPANT_SELECT,
  person: { select: { kind: true, mergedIntoId: true, memberId: true, name: true } },
} satisfies Prisma.CallParticipantSelect;

export interface CallExternalSpeaker {
  readonly participantId: string;
  readonly personId: string;
  readonly name: string;
}

export const loadCallExternalSpeakers = Effect.fn("dmExtras.promises.callExternalSpeakers")(
  function* (callId: string) {
    const db = yield* PrismaService;

    const participants = yield* db.callParticipant.findMany({
      where: { callId },
      select: SPEAKER_SELECT,
    });

    return Array.filterMap(participants, (participant) =>
      Option.map(
        externalPersonOf(participant),
        (personId): CallExternalSpeaker => ({
          participantId: participant.id,
          personId,
          name: participant.person?.name ?? "",
        }),
      ),
    );
  },
);

const PROMISE_TURNS_BEFORE = 3;

const PROMISE_TURNS_AFTER = 1;

const NAME_TOKEN_MIN_LENGTH = 3;

const wordsOf = (text: string) =>
  Array.filter(text.toLowerCase().split(/[^\p{L}\p{N}]+/u), (word) => word !== "");

export interface PromiseTurn {
  readonly id: string;
  readonly participantId: string;
  readonly text: string;
}

export interface PromiseExternalCounterpartsOptions {
  readonly turns: ReadonlyArray<PromiseTurn>;
  readonly externals: ReadonlyArray<CallExternalSpeaker>;
  readonly lineId: string;
}

export const promiseExternalCounterparts = ({
  turns,
  externals,
  lineId,
}: PromiseExternalCounterpartsOptions) =>
  pipe(
    Array.findFirstIndex(turns, ({ id }) => id === lineId),
    Option.flatMap((index) =>
      Option.map(Array.get(turns, index), (line) => {
        const before = Math.min(index, PROMISE_TURNS_BEFORE);
        const present = Array.map(
          Array.take(Array.drop(turns, index - before), before + 1 + PROMISE_TURNS_AFTER),
          ({ participantId }) => participantId,
        );
        const said = wordsOf(line.text);
        const named = (name: string) =>
          Array.some(
            Array.filter(wordsOf(name), (token) => token.length >= NAME_TOKEN_MIN_LENGTH),
            (token) => Array.contains(said, token),
          );

        return Array.dedupe(
          Array.filterMap(externals, ({ participantId, personId, name }) =>
            Option.liftPredicate(
              personId,
              () => Array.contains(present, participantId) || named(name),
            ),
          ),
        );
      }),
    ),
    Option.getOrElse(() => Array.empty<string>()),
  );

export interface PromisePersonCounterparts {
  readonly promiseId: string;
  readonly personIds: ReadonlyArray<string>;
}

export const recordPersonCounterparts = Effect.fn("dmExtras.promises.personCounterparts")(
  function* (counterparts: ReadonlyArray<PromisePersonCounterparts>) {
    const db = yield* PrismaService;

    const rows = Array.flatMap(counterparts, ({ promiseId, personIds }) =>
      Array.map(personIds, (personId) => ({ promiseId, personId })),
    );

    if (!Array.isNonEmptyReadonlyArray(rows)) return 0;

    const created = yield* db.memberPromisePersonCounterpart.createMany({
      data: rows,
      skipDuplicates: true,
    });

    return created.count;
  },
);
