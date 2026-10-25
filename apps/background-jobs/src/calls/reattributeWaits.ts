import type { Prisma } from "@reintersect/database";
import type { FollowedWait, WaitFollow } from "#people/followExternalWaits";
import { PrismaService } from "@reintersect/database";
import { isProbableResolution } from "@reintersect/voice";
import { Array, Effect, HashMap, HashSet, Match, Option, pipe } from "effect";
import { followExternalWaits } from "#people/followExternalWaits";

const PARTY_SELECT = {
  memberId: true,
  personId: true,
  voiceResolution: true,
  person: { select: { kind: true, memberId: true, mergedIntoId: true } },
} satisfies Prisma.CallParticipantSelect;

const ASK_SELECT = {
  id: true,
  segmentSeq: true,
  transcriptVersion: true,
  addresseeMemberId: true,
  addresseePersonId: true,
  addresseePerson: { select: { mergedIntoId: true } },
  speaker: { select: PARTY_SELECT },
  addresseeParticipant: { select: PARTY_SELECT },
} satisfies Prisma.CallLiveItemSelect;

type CallParty = Prisma.CallParticipantGetPayload<{ select: typeof PARTY_SELECT }>;

type AskAddressee =
  | { readonly _tag: "external"; readonly personId: string }
  | { readonly _tag: "member"; readonly memberId: string }
  | { readonly _tag: "unresolved" };

interface AskAddresseeColumns {
  readonly addresseePersonId: string | null;
  readonly addresseeMemberId: string | null;
}

export interface CallAsk extends AskAddresseeColumns {
  readonly id: string;
  readonly seq: number;
  readonly transcriptVersion: number;
  readonly askerPersonId: string | null;
  readonly addressee: AskAddressee;
  readonly probable: boolean;
}

const personRoot = ({ personId, person }: CallParty) =>
  Option.fromNullable(person?.mergedIntoId ?? personId);

const addresseeOf = (party: CallParty) =>
  pipe(
    Option.fromNullable(party.memberId ?? party.person?.memberId),
    Option.map((memberId): AskAddressee => ({ _tag: "member", memberId })),
    Option.orElse(() =>
      pipe(
        personRoot(party),
        Option.filter(() => party.person?.kind === "external"),
        Option.map((personId): AskAddressee => ({ _tag: "external", personId })),
      ),
    ),
    Option.getOrElse((): AskAddressee => ({ _tag: "unresolved" })),
  );

const addresseeColumns = Match.type<AskAddressee>().pipe(
  Match.withReturnType<Option.Option<AskAddresseeColumns>>(),
  Match.tag("external", ({ personId }) =>
    Option.some({ addresseePersonId: personId, addresseeMemberId: null }),
  ),
  Match.tag("member", ({ memberId }) =>
    Option.some({ addresseePersonId: null, addresseeMemberId: memberId }),
  ),
  Match.tag("unresolved", () => Option.none()),
  Match.exhaustive,
);

export const refreshAskAddressees = Effect.fn("calls.reattribute.refreshAsks")(function* (
  callId: string,
) {
  const db = yield* PrismaService;

  const rows = yield* db.callLiveItem.findMany({
    where: { callId, kind: "ask", status: "open", addresseeParticipantId: { not: null } },
    orderBy: [{ atMs: "asc" }, { id: "asc" }],
    select: ASK_SELECT,
  });
  const asks = Array.filterMap(rows, (row) =>
    Option.map(
      Option.fromNullable(row.addresseeParticipant),
      (party): CallAsk => ({
        id: row.id,
        seq: row.segmentSeq,
        transcriptVersion: row.transcriptVersion,
        addresseePersonId: row.addresseePerson?.mergedIntoId ?? row.addresseePersonId,
        addresseeMemberId: row.addresseeMemberId,
        askerPersonId: Option.getOrNull(personRoot(row.speaker)),
        addressee: addresseeOf(party),
        probable: isProbableResolution(party.voiceResolution),
      }),
    ),
  );
  const readdressed = Array.filterMap(asks, (ask) =>
    pipe(
      addresseeColumns(ask.addressee),
      Option.filter(
        (columns) =>
          columns.addresseePersonId !== ask.addresseePersonId ||
          columns.addresseeMemberId !== ask.addresseeMemberId,
      ),
      Option.map((data) => ({ id: ask.id, data })),
    ),
  );

  yield* Effect.forEach(
    readdressed,
    ({ id, data }) => db.callLiveItem.updateMany({ where: { id, status: "open" }, data }),
    { discard: true },
  );
  yield* Effect.annotateCurrentSpan({ "call.reattribute.readdressed_asks": readdressed.length });

  return asks;
});

export interface CallTranscriptOptions {
  readonly callId: string;
  readonly transcriptVersion: number;
}

interface TurnSpeakersOptions extends CallTranscriptOptions {
  readonly seqs: ReadonlyArray<number>;
}

export const turnSpeakers = Effect.fn("calls.reattribute.turnSpeakers")(function* ({
  callId,
  transcriptVersion,
  seqs,
}: TurnSpeakersOptions) {
  const db = yield* PrismaService;

  const turns = yield* db.callTranscriptSegment.findMany({
    where: { callId, transcriptVersion, seq: { in: Array.dedupe(seqs) } },
    select: {
      seq: true,
      participantId: true,
      participant: {
        select: {
          memberId: true,
          personId: true,
          person: { select: { mergedIntoId: true, memberId: true } },
        },
      },
    },
  });

  return HashMap.fromIterable(
    Array.map(
      turns,
      ({ seq, participantId, participant }) =>
        [
          seq,
          {
            participantId,
            memberId: participant.memberId ?? participant.person?.memberId ?? null,
            personId: participant.person?.mergedIntoId ?? participant.personId,
          },
        ] as const,
    ),
  );
});

interface WaitTurnSeqOptions {
  readonly callId: string;
  readonly sourceRef: string;
}

const waitTurnSeq = ({ callId, sourceRef }: WaitTurnSeqOptions) =>
  pipe(
    Option.liftPredicate(sourceRef, (ref) => ref.startsWith(`${callId}:`)),
    Option.map((ref) => Number(ref.slice(callId.length + 1))),
    Option.filter(Number.isInteger),
  );

interface AskOfWaitOptions {
  readonly asks: ReadonlyArray<CallAsk>;
  readonly wait: FollowedWait;
  readonly seq: number;
}

const askOfWait = ({ asks, wait, seq }: AskOfWaitOptions) => {
  const atLine = Array.filter(asks, (ask) => ask.seq === seq);

  return pipe(
    Array.findFirst(atLine, ({ addresseePersonId }) => addresseePersonId === wait.personId),
    Option.orElse(() =>
      Array.findFirst(
        atLine,
        ({ addressee }) => addressee._tag === "external" && addressee.personId === wait.personId,
      ),
    ),
    Option.orElse(() =>
      Option.flatMap(
        Option.liftPredicate(atLine, (found) => found.length === 1),
        Array.head,
      ),
    ),
  );
};

const askedNext = (ask: CallAsk, wait: FollowedWait) =>
  Match.value(ask.addressee).pipe(
    Match.withReturnType<Option.Option<string>>(),
    Match.tag("external", ({ personId }) =>
      Option.liftPredicate(personId, (id) => id !== ask.askerPersonId),
    ),
    Match.tag("member", () => Option.none()),
    Match.tag("unresolved", () => Option.some(wait.personId)),
    Match.exhaustive,
  );

export interface FollowCallWaitsOptions extends CallTranscriptOptions {
  readonly asks: ReadonlyArray<CallAsk>;
}

export const followCallExternalWaits = Effect.fn("calls.reattribute.followExternalWaits")(
  function* ({ callId, transcriptVersion, asks }: FollowCallWaitsOptions) {
    const db = yield* PrismaService;

    const open = yield* db.conversationExternalWait.findMany({
      where: { source: "call", sourceRef: { startsWith: `${callId}:` }, resolvedAt: null },
      select: { id: true, personId: true, postId: true, sourceRef: true, probable: true },
    });

    if (!Array.isNonEmptyReadonlyArray(open)) return { moved: 0, retracted: 0, reflagged: 0 };

    const externals = yield* db.callParticipant.findMany({
      where: { callId, memberId: null, person: { kind: "external" } },
      select: { personId: true, person: { select: { mergedIntoId: true } } },
    });
    const onCall = HashSet.fromIterable(
      Array.filterMap(externals, ({ personId, person }) =>
        Option.fromNullable(person?.mergedIntoId ?? personId),
      ),
    );
    const speakerOf = yield* turnSpeakers({
      callId,
      transcriptVersion,
      seqs: Array.getSomes(Array.map(open, ({ sourceRef }) => waitTurnSeq({ callId, sourceRef }))),
    });
    const current = Array.filter(asks, (ask) => ask.transcriptVersion === transcriptVersion);

    const followOf = (wait: FollowedWait): WaitFollow => {
      const seq = waitTurnSeq({ callId, sourceRef: wait.sourceRef });
      const stale =
        !HashSet.has(onCall, wait.personId) ||
        pipe(
          seq,
          Option.flatMap((line) => HashMap.get(speakerOf, line)),
          Option.exists((speaker) => speaker.personId === wait.personId),
        );

      return pipe(
        seq,
        Option.flatMap((line) => askOfWait({ asks: current, wait, seq: line })),
        Option.match({
          onNone: () => ({
            wait,
            personId: Option.liftPredicate(wait.personId, () => !stale),
            probable: wait.probable,
          }),
          onSome: (ask) => ({ wait, personId: askedNext(ask, wait), probable: ask.probable }),
        }),
      );
    };

    return yield* followExternalWaits(Array.map(open, followOf));
  },
);
