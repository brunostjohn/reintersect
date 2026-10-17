import type { TeamMemberReadStateSource } from "@reintersect/zero/helpers";
import type { ActorUser } from "@/components/chat/model/actorIdentityTypes";
import { m } from "@reintersect/copy/messages";
import { decodeUlidTime, isUlid } from "@reintersect/database/ulid";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { teamMemberReadState } from "@reintersect/zero/helpers";
import { Array, Option, Order, pipe } from "effect";

export const CONVERSATIONS_PERSON_FILTER_LIMIT = 12;

export interface ConversationsPerson {
  readonly memberId: string;
  readonly name: string;
  readonly user: ActorUser | null;
}

interface TeamMemberSource extends TeamMemberReadStateSource {
  readonly memberId: string;
  readonly lastVisitedAt?: number | null;
  readonly member?: { readonly user?: ActorUser | null } | null | undefined;
}

interface PeopleOptions {
  readonly members: ReadonlyArray<TeamMemberSource>;
  readonly viewerId: string;
}

interface RankedPerson {
  readonly person: ConversationsPerson;
  readonly activeAt: number;
}

interface PickPeopleOptions {
  readonly top: ReadonlyArray<ConversationsPerson>;
  readonly found: ReadonlyArray<ConversationsPerson>;
  readonly query: string;
  readonly selected: ConversationsPerson | undefined;
}

export const chatReadAt = (entryId: string | null | undefined) =>
  pipe(
    Option.fromNullable(entryId),
    Option.filter(isUlid),
    Option.map(decodeUlidTime),
    Option.getOrNull,
  );

const byViewerThenActivityThenName = (viewerId: string) =>
  Order.combineAll([
    Order.mapInput(
      Order.reverse(Order.boolean),
      ({ person }: RankedPerson) => person.memberId === viewerId,
    ),
    Order.mapInput(Order.reverse(Order.number), ({ activeAt }: RankedPerson) => activeAt),
    Order.mapInput(Order.string, ({ person }: RankedPerson) => person.name.toLocaleLowerCase()),
  ]);

export const conversationsPeople = ({ members, viewerId }: PeopleOptions) =>
  Array.map(
    Array.sort(
      Array.map(
        Array.dedupeWith(members, (a, b) => a.memberId === b.memberId),
        (source): RankedPerson => {
          const { memberId, member, lastVisitedAt } = source;
          const { chatReadEntryId } = teamMemberReadState(source);

          return {
            person: {
              memberId,
              name:
                memberId === viewerId
                  ? m.common_labels_you()
                  : userDisplayName(member?.user, m.common_labels_member()),
              user: member?.user ?? null,
            },
            activeAt: Math.max(chatReadAt(chatReadEntryId) ?? 0, lastVisitedAt ?? 0),
          };
        },
      ),
      byViewerThenActivityThenName(viewerId),
    ),
    ({ person }) => person,
  );

const namePrefixFirst = (needle: string) =>
  Order.mapInput(Order.reverse(Order.boolean), ({ name }: ConversationsPerson) =>
    name.toLocaleLowerCase().startsWith(needle),
  );

export const pickConversationsPeople = ({ top, found, query, selected }: PickPeopleOptions) => {
  const needle = query.trim().toLocaleLowerCase();

  if (needle) {
    return Array.take(
      Array.sort(found, namePrefixFirst(needle)),
      CONVERSATIONS_PERSON_FILTER_LIMIT,
    );
  }

  const shown = Array.take(top, CONVERSATIONS_PERSON_FILTER_LIMIT);

  return selected === undefined ||
    Array.some(shown, ({ memberId }) => memberId === selected.memberId)
    ? shown
    : Array.append(shown, selected);
};
