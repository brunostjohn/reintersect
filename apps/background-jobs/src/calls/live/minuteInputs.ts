import type {
  CallMinuteKnownItem,
  CallMinutePerson,
  CallMinutePersonStatus,
} from "@reintersect/agent-memory/prompts";
import type { Prisma } from "@reintersect/database";
import type { CallAgendaItemWire, CallAgendaWire } from "@reintersect/effect/schema/callLive";
import type {
  CircleMember,
  GroundedMinuteItem,
  LiveTranscriptSegment,
  RoomAwayIdentity,
  RoomIdentity,
} from "./types";
import { voiceDisplayNumbers } from "@reintersect/calls";
import {
  displayNameForParticipant,
  memberIdentity,
  summaryHandlesByParticipant,
} from "@reintersect/effect/calls";
import { Array, HashMap, HashSet, Option, Order, pipe } from "effect";

export const CALL_MINUTE_PEOPLE_MAX = 60;

export const CALL_MINUTE_KNOWN_MAX = 30;

export const MINUTE_PARTICIPANT_SELECT = {
  id: true,
  kind: true,
  identity: true,
  memberId: true,
  personId: true,
  deviceParticipantId: true,
  voiceIndex: true,
  guestName: true,
  firstJoinedAt: true,
  createdAt: true,
  actor: { select: { externalWorkspaceName: true } },
  person: { select: { name: true, kind: true, memberId: true } },
  member: { select: { user: { select: { name: true, firstName: true, lastName: true } } } },
} satisfies Prisma.CallParticipantSelect;

type MinuteParticipantRow = Prisma.CallParticipantGetPayload<{
  select: typeof MINUTE_PARTICIPANT_SELECT;
}>;

export const MINUTE_STORED_ITEM_SELECT = {
  id: true,
  kind: true,
  text: true,
  segmentSeq: true,
  ownerParticipantId: true,
  addresseeMemberId: true,
  addresseePersonId: true,
} satisfies Prisma.CallLiveItemSelect;

export type MinuteStoredItem = Prisma.CallLiveItemGetPayload<{
  select: typeof MINUTE_STORED_ITEM_SELECT;
}>;

export interface MinutePerson extends CallMinutePerson {
  readonly participantId: Option.Option<string>;
  readonly memberId: Option.Option<string>;
  readonly externalPersonId: Option.Option<string>;
}

const circleFirst = Order.reverse(
  Order.mapInput(Order.boolean, ({ inCircle }: CircleMember) => inCircle),
);

export const handlesBy = (
  people: ReadonlyArray<MinutePerson>,
  key: (person: MinutePerson) => Option.Option<string>,
) =>
  HashMap.fromIterable(
    Array.filterMap(people, (person) =>
      Option.map(key(person), (id) => [id, person.handle] as const),
    ),
  );

interface HandledParticipant {
  readonly row: MinuteParticipantRow;
  readonly handle: string;
}

const devicesFirst = Order.mapInput(
  Order.boolean,
  ({ row }: HandledParticipant) => row.kind === "voice",
);

const handleParticipants = (participants: ReadonlyArray<MinuteParticipantRow>) =>
  Array.map(participants, (row) => ({ ...row, personMemberId: row.person?.memberId ?? null }));

export interface MinuteSpeakerHandlesOptions {
  readonly participants: ReadonlyArray<MinuteParticipantRow>;
  readonly finals: ReadonlyArray<LiveTranscriptSegment>;
}

export const minuteSpeakerHandles = ({ participants, finals }: MinuteSpeakerHandlesOptions) =>
  HashMap.fromIterable(
    summaryHandlesByParticipant({
      participants: handleParticipants(participants),
      speakerIds: new Set(Array.map(finals, ({ participantId }) => participantId)),
    }),
  );

export interface MinutePresenceOptions {
  readonly present: ReadonlyArray<RoomIdentity>;
  readonly away: ReadonlyArray<RoomAwayIdentity>;
}

const presenceOf = ({ present, away }: MinutePresenceOptions) => {
  const inRoom = HashSet.fromIterable(Array.map(present, ({ identity }) => identity));
  const stepped = HashSet.fromIterable(Array.map(away, ({ identity }) => identity));

  return (identity: string): CallMinutePersonStatus => {
    if (!HashSet.has(inRoom, identity)) return "absent";

    return HashSet.has(stepped, identity) ? "away" : "here";
  };
};

export interface MinutePeopleOptions extends MinutePresenceOptions {
  readonly participants: ReadonlyArray<MinuteParticipantRow>;
  readonly finals: ReadonlyArray<LiveTranscriptSegment>;
  readonly roster: ReadonlyArray<CircleMember>;
}

export const minutePeople = ({
  participants,
  finals,
  roster,
  ...presence
}: MinutePeopleOptions) => {
  const statusOf = presenceOf(presence);
  const byId = HashMap.fromIterable(Array.map(participants, (row) => [row.id, row] as const));
  const voiceNumbers = voiceDisplayNumbers(participants);
  const handles = summaryHandlesByParticipant({
    participants: handleParticipants(participants),
    speakerIds: new Set(Array.map(finals, ({ participantId }) => participantId)),
  });

  const onCall = pipe(
    Array.fromIterable(handles),
    Array.filterMap(([participantId, handle]) =>
      Option.map(HashMap.get(byId, participantId), (row): HandledParticipant => ({ row, handle })),
    ),
    Array.sort(devicesFirst),
    Array.dedupeWith((left, right) => left.handle === right.handle),
    Array.map(
      ({ row, handle }): MinutePerson => ({
        handle,
        name: displayNameForParticipant({ ...row, voiceNumber: voiceNumbers.get(row.id) ?? null }),
        status: row.kind === "voice" ? "here" : statusOf(row.identity),
        guest: row.memberId === null,
        participantId: Option.some(row.id),
        memberId: Option.fromNullable(row.memberId),
        externalPersonId: Option.filter(
          Option.fromNullable(row.personId),
          () => row.memberId === null && row.person?.kind === "external",
        ),
      }),
    ),
  );
  const seated = HashSet.fromIterable(Array.filterMap(onCall, ({ memberId }) => memberId));
  const elsewhere = pipe(
    roster,
    Array.filter(({ memberId }) => !HashSet.has(seated, memberId)),
    Array.sort(circleFirst),
    Array.take(Math.max(CALL_MINUTE_PEOPLE_MAX - onCall.length, 0)),
    Array.map(
      (member, index): MinutePerson => ({
        handle: `w${index + 1}`,
        name: member.name,
        status: statusOf(memberIdentity(member.memberId)),
        guest: false,
        participantId: Option.none(),
        memberId: Option.some(member.memberId),
        externalPersonId: Option.none(),
      }),
    ),
  );

  return [...onCall, ...elsewhere];
};

export interface KnownItemsOptions {
  readonly items: ReadonlyArray<MinuteStoredItem>;
  readonly people: ReadonlyArray<MinutePerson>;
  readonly participants: ReadonlyArray<Pick<MinuteParticipantRow, "id" | "personId">>;
  readonly speakers: HashMap.HashMap<string, string>;
}

export const knownItems = ({ items, people, participants, speakers }: KnownItemsOptions) => {
  const byParticipant = HashMap.union(
    speakers,
    handlesBy(people, ({ participantId }) => participantId),
  );
  const byMember = handlesBy(people, ({ memberId }) => memberId);
  const byPerson = HashMap.fromIterable(
    Array.filterMap(participants, ({ id, personId }) =>
      Option.all([Option.fromNullable(personId), HashMap.get(speakers, id)]),
    ),
  );

  const handleIn = (found: HashMap.HashMap<string, string>, id: string | null) =>
    Option.flatMap(Option.fromNullable(id), (key) => HashMap.get(found, key));

  return pipe(
    items,
    Array.takeRight(CALL_MINUTE_KNOWN_MAX),
    Array.map(
      (item): CallMinuteKnownItem => ({
        kind: item.kind,
        text: item.text,
        owner: Option.getOrNull(handleIn(byParticipant, item.ownerParticipantId)),
        addressee: pipe(
          handleIn(byMember, item.addresseeMemberId),
          Option.orElse(() => handleIn(byPerson, item.addresseePersonId)),
          Option.getOrNull,
        ),
      }),
    ),
  );
};

type HeardItem = Pick<
  GroundedMinuteItem,
  "kind" | "seq" | "ownerParticipantId" | "addresseeMemberId" | "addresseePersonId"
>;

export interface HeldItemsOptions {
  readonly stored: ReadonlyArray<MinuteStoredItem>;
  readonly people: ReadonlyArray<MinutePerson>;
}

export const heldItems = ({ stored, people }: HeldItemsOptions) => {
  const members = HashMap.fromIterable(
    Array.filterMap(people, ({ participantId, memberId }) => Option.all([participantId, memberId])),
  );

  const personOf = ({ ownerParticipantId, addresseeMemberId, addresseePersonId }: HeardItem) =>
    pipe(
      ownerParticipantId,
      Option.map((participantId) =>
        Option.getOrElse(HashMap.get(members, participantId), () => participantId),
      ),
      Option.orElse(() => addresseeMemberId),
      Option.orElse(() => addresseePersonId),
    );
  const kindKey = ({ seq, kind }: HeardItem) => `${seq}:${kind}`;
  const personKey = (item: HeardItem) =>
    Option.map(personOf(item), (person) => `${item.seq}@${person}`);

  const ids = HashSet.fromIterable(Array.map(stored, ({ id }) => id));
  const keys = HashSet.fromIterable(
    Array.flatMap(stored, (row) => {
      const heard = {
        kind: row.kind,
        seq: row.segmentSeq,
        ownerParticipantId: Option.fromNullable(row.ownerParticipantId),
        addresseeMemberId: Option.fromNullable(row.addresseeMemberId),
        addresseePersonId: Option.fromNullable(row.addresseePersonId),
      };

      return [kindKey(heard), ...Option.toArray(personKey(heard))];
    }),
  );

  return (item: GroundedMinuteItem) =>
    HashSet.has(ids, item.id) ||
    HashSet.has(
      keys,
      Option.getOrElse(personKey(item), () => kindKey(item)),
    );
};

export const openAgenda = (agenda: Option.Option<CallAgendaWire>) =>
  pipe(
    agenda,
    Option.map(({ items }) => items),
    Option.getOrElse(() => Array.empty<CallAgendaItemWire>()),
    Array.filter(({ coveredAt, kind }) => coveredAt === null && kind !== "promise"),
    Array.map((item, index) => ({ handle: `i${index + 1}`, item })),
  );
