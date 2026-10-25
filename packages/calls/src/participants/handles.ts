import type {
  HandleCreditParticipant,
  ResolveSummaryHandlesOptions,
  SummaryHandleCreditsOptions,
  SummaryHandleParticipant,
  SummaryHandlePrefix,
  SummaryHandlesOptions,
} from "./types";
import { Array, Equivalence, Option, Order, pipe, Record } from "effect";

interface SummaryHuman {
  readonly prefix: SummaryHandlePrefix;
  readonly participants: Array.NonEmptyReadonlyArray<SummaryHandleParticipant>;
}

const epochMs = (value: Date | number) => new Date(value).getTime();

const joinOrder = Order.combine(
  Order.mapInput(Order.number, ({ firstJoinedAt }: SummaryHandleParticipant) =>
    firstJoinedAt === null ? Number.POSITIVE_INFINITY : epochMs(firstJoinedAt),
  ),
  Order.mapInput(Order.number, ({ createdAt }: SummaryHandleParticipant) => epochMs(createdAt)),
);

const humanOrder = Order.mapInput(joinOrder, ({ participants }: SummaryHuman) =>
  Array.min(participants, joinOrder),
);

const voicesLast = Order.mapInput(
  Order.boolean,
  ({ kind }: SummaryHandleParticipant) => kind === "voice",
);

const memberOf = ({ memberId, personMemberId }: SummaryHandleParticipant) =>
  memberId ?? personMemberId ?? null;

const humanKey = (participant: SummaryHandleParticipant) =>
  memberOf(participant) ?? participant.personId ?? participant.id;

const hasMember = (participant: SummaryHandleParticipant) =>
  participant.kind === "member" || memberOf(participant) !== null;

export const summaryHandlesByParticipant = ({
  participants,
  speakerIds,
}: SummaryHandlesOptions) => {
  const humans = pipe(
    participants,
    Array.filter(({ kind }) => kind !== "agent"),
    Array.groupBy(humanKey),
    Record.values,
    Array.filter((grouped) =>
      Array.some(
        grouped,
        ({ id, kind, firstJoinedAt }) =>
          firstJoinedAt !== null || kind === "voice" || speakerIds.has(id),
      ),
    ),
    Array.map(
      (grouped): SummaryHuman => ({
        prefix: Array.some(grouped, hasMember) ? "m" : "g",
        participants: grouped,
      }),
    ),
    Array.sort(humanOrder),
  );

  const handlesFor = (prefix: SummaryHandlePrefix) =>
    pipe(
      humans,
      Array.filter((human) => human.prefix === prefix),
      Array.flatMap((human, index) =>
        Array.map(human.participants, ({ id }) => [id, `${prefix}${index + 1}`] as const),
      ),
    );

  return new Map<string, string>([...handlesFor("m"), ...handlesFor("g")]);
};

export const resolveSummaryHandles = ({ stored, ...options }: ResolveSummaryHandlesOptions) =>
  Option.match(Option.fromNullable(stored), {
    onNone: () => summaryHandlesByParticipant(options),
    onSome: (groups) =>
      new Map(
        Array.flatMap(Record.toEntries(groups), ([handle, participantIds]) =>
          Array.map(participantIds, (participantId) => [participantId, handle] as const),
        ),
      ),
  });

export const summaryHandleGroups = (handles: ReadonlyMap<string, string>) =>
  Record.map(
    Array.groupBy(Array.fromIterable(handles), ([, handle]) => handle),
    (entries) => Array.map(entries, ([participantId]) => participantId),
  );

const creditKey = ({ id, memberId, personRootId }: HandleCreditParticipant) =>
  memberId ?? personRootId ?? id;

export const summaryHandleCredits = ({ handles, participants }: SummaryHandleCreditsOptions) =>
  pipe(
    participants,
    Array.filterMap((participant) =>
      Option.map(
        Option.fromNullable(handles.get(participant.id)),
        (handle) => [handle, creditKey(participant)] as const,
      ),
    ),
    Array.groupBy(([handle]) => handle),
    Record.map((entries) =>
      pipe(
        entries,
        Array.map(([, key]) => key),
        Array.dedupe,
        Array.sort(Order.string),
      ),
    ),
  );

export const sameHandleCredits = Record.getEquivalence(Array.getEquivalence(Equivalence.string));

export const participantIdByHandle = (options: ResolveSummaryHandlesOptions) => {
  const handles = resolveSummaryHandles(options);

  return new Map(
    pipe(
      options.participants,
      Array.sort(voicesLast),
      Array.filterMap(({ id }) =>
        Option.map(Option.fromNullable(handles.get(id)), (handle) => [handle, id] as const),
      ),
      Array.dedupeWith(([left], [right]) => left === right),
    ),
  );
};
