import { userDisplayName } from "@reintersect/effect/clientUtils";
import { isNotificationMuteActive } from "@reintersect/effect/schema";
import { Array, Duration, Option, Order, pipe, Record } from "effect";

export const PERSON_PROMISE_DUE_WINDOW = Duration.days(1);

export interface PersonMessageInput {
  readonly id: string;
  readonly content: unknown;
  readonly kind?: string;
  readonly createdAt: number;
}

export interface PersonConversationInput {
  readonly unreadCount: number;
  readonly markedUnreadAt: number | null;
  readonly notificationsMutedAt: number | null;
  readonly notificationsMutedUntil: number | null;
}

export interface PersonInput {
  readonly id: string;
  readonly createdAt: number;
  readonly subtitle?: string | null;
  readonly user?: {
    readonly firstName: string | null;
    readonly lastName: string | null;
    readonly name?: string | null;
  } | null;
  readonly fromConversations: ReadonlyArray<PersonConversationInput>;
  readonly fromChatMessages?: PersonMessageInput | null;
  readonly toChatMessages?: PersonMessageInput | null;
  readonly pinnedBy?: { readonly position: string } | null;
}

export interface PairStateInput {
  readonly memberAId: string;
  readonly memberBId: string;
  readonly waitingOnMemberIds: ReadonlyArray<string>;
  readonly waitingSince: number | null;
  readonly updatedAt: number;
}

export interface PromiseInput {
  readonly ownerMemberId: string;
  readonly text: string;
  readonly dueAt: number | null;
  readonly createdAt: number;
  readonly counterparts: ReadonlyArray<{ readonly memberId: string }>;
}

export interface MentionInput {
  readonly reasonActorId: string | null;
  readonly reasonAt: number;
}

export interface CoActivityInput {
  readonly memberId: string;
  readonly lastMessageAt: number | null;
}

export interface DuePromise {
  readonly text: string;
  readonly dueAt: number;
}

export interface LastMessage {
  readonly message: PersonMessageInput;
  readonly mine: boolean;
}

export interface PersonSignal<P extends PersonInput = PersonInput> {
  readonly person: P;
  readonly personId: string;
  readonly name: string;
  readonly pinPosition: string | null;
  readonly muted: boolean;
  readonly unreadCount: number;
  readonly markedUnread: boolean;
  readonly waitingOnYou: boolean;
  readonly waitingAt: number | null;
  readonly duePromise: DuePromise | null;
  readonly lastMessage: LastMessage | null;
  readonly incomingAt: number | null;
  readonly touchedAt: number | null;
  readonly coActiveAt: number | null;
  readonly joinedAt: number;
}

export interface PersonSignalContextOptions {
  readonly viewerId: string;
  readonly pairStates: ReadonlyArray<PairStateInput>;
  readonly promises: ReadonlyArray<PromiseInput>;
  readonly mentions: ReadonlyArray<MentionInput>;
  readonly coActivity: ReadonlyArray<CoActivityInput>;
  readonly now: number;
}

export interface BuildPersonSignalsOptions<P extends PersonInput>
  extends PersonSignalContextOptions {
  readonly people: ReadonlyArray<P>;
}

interface PromiseLink {
  readonly personId: string;
  readonly promise: PromiseInput;
  readonly mine: boolean;
}

const latest = (times: ReadonlyArray<number | null | undefined>) =>
  pipe(
    Array.filterMap(times, Option.fromNullable),
    Array.match({ onEmpty: () => null, onNonEmpty: (values) => Math.max(...values) }),
  );

type TimedEntry = readonly [id: string | null, at: number | null];

const latestById = (entries: ReadonlyArray<TimedEntry>) =>
  Record.map(
    Array.groupBy(
      Array.filterMap(entries, ([id, at]) =>
        id === null ? Option.none() : Option.some({ id, at }),
      ),
      ({ id }) => id,
    ),
    (group) => latest(Array.map(group, ({ at }) => at)),
  );

const promiseLinks = (promises: ReadonlyArray<PromiseInput>, viewerId: string) =>
  Array.flatMap(promises, (promise): ReadonlyArray<PromiseLink> => {
    if (promise.ownerMemberId === viewerId) {
      return Array.filterMap(promise.counterparts, ({ memberId }) =>
        memberId === viewerId
          ? Option.none()
          : Option.some({ personId: memberId, promise, mine: true }),
      );
    }

    return Array.some(promise.counterparts, ({ memberId }) => memberId === viewerId)
      ? [{ personId: promise.ownerMemberId, promise, mine: false }]
      : [];
  });

const promiseTouchedAt = ({ promise }: PromiseLink, now: number) =>
  Math.max(promise.createdAt, Math.min(promise.dueAt ?? 0, now));

const EARLIEST_DUE = Order.mapInput(Order.number, ({ dueAt }: DuePromise) => dueAt);

const duePromiseOf = (links: ReadonlyArray<PromiseLink>, now: number) =>
  pipe(
    Array.filterMap(links, ({ promise, mine }) =>
      mine &&
      promise.dueAt !== null &&
      promise.dueAt <= now + Duration.toMillis(PERSON_PROMISE_DUE_WINDOW)
        ? Option.some({ text: promise.text, dueAt: promise.dueAt })
        : Option.none(),
    ),
    Array.sort(EARLIEST_DUE),
    Array.head,
    Option.getOrNull,
  );

const lastMessageOf = (person: PersonInput) => {
  const theirs = person.fromChatMessages ?? null;
  const mine = person.toChatMessages ?? null;

  if (mine !== null && (theirs === null || mine.createdAt > theirs.createdAt)) {
    return { message: mine, mine: true };
  }

  return theirs === null ? null : { message: theirs, mine: false };
};

const partnerOf = ({ memberAId, memberBId }: PairStateInput, viewerId: string) =>
  memberAId === viewerId ? memberBId : memberAId;

export const personSignalContext = ({
  viewerId,
  pairStates,
  promises,
  mentions,
  coActivity,
  now,
}: PersonSignalContextOptions) => ({
  viewerId,
  now,
  pairByPerson: new Map(
    Array.map(pairStates, (state) => [partnerOf(state, viewerId), state] as const),
  ),
  promisesByPerson: Array.groupBy(promiseLinks(promises, viewerId), ({ personId }) => personId),
  mentionAt: latestById(
    Array.map(mentions, ({ reasonActorId, reasonAt }): TimedEntry => [reasonActorId, reasonAt]),
  ),
  coActiveAt: latestById(
    Array.map(coActivity, ({ memberId, lastMessageAt }): TimedEntry => [memberId, lastMessageAt]),
  ),
});

export type PersonSignalContext = ReturnType<typeof personSignalContext>;

export const personSignalOf = <P extends PersonInput>(
  { viewerId, now, pairByPerson, promisesByPerson, mentionAt, coActiveAt }: PersonSignalContext,
  person: P,
): PersonSignal<P> => {
  const conversation = Array.head(person.fromConversations).pipe(Option.getOrNull);
  const pair = pairByPerson.get(person.id);
  const links = Record.get(promisesByPerson, person.id).pipe(Option.getOrElse(() => []));
  const lastMessage = lastMessageOf(person);
  const waitingOnYou = pair !== undefined && Array.contains(pair.waitingOnMemberIds, viewerId);
  const waitingAt = waitingOnYou ? (pair.waitingSince ?? pair.updatedAt) : null;

  return {
    person,
    personId: person.id,
    name: userDisplayName(person.user),
    pinPosition: person.pinnedBy?.position ?? null,
    muted: isNotificationMuteActive(conversation, now),
    unreadCount: conversation?.unreadCount ?? 0,
    markedUnread: conversation?.markedUnreadAt != null,
    waitingOnYou,
    waitingAt,
    duePromise: duePromiseOf(links, now),
    lastMessage,
    incomingAt: person.fromChatMessages?.createdAt ?? null,
    touchedAt: latest([
      lastMessage?.message.createdAt,
      waitingAt,
      mentionAt[person.id],
      ...Array.map(links, (link) => promiseTouchedAt(link, now)),
    ]),
    coActiveAt: coActiveAt[person.id] ?? null,
    joinedAt: person.createdAt,
  };
};

export const buildPersonSignals = <P extends PersonInput>({
  people,
  ...options
}: BuildPersonSignalsOptions<P>): ReadonlyArray<PersonSignal<P>> => {
  const context = personSignalContext(options);

  return Array.map(people, (person) => personSignalOf(context, person));
};
