import { Array, Option, Order } from "effect";
import { pinnedEntryId } from "@/lib/tabBar/layout";

export const TAB_BAR_PIN_GROUP_LIMIT = 7;

export interface PinnableTeam {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly emoji: string;
}

export interface PinnableMembership {
  readonly pinPosition: string | null;
  readonly team?: PinnableTeam | null;
}

export interface PinnablePerson {
  readonly id: string;
  readonly pinnedBy?: { readonly position: string } | null;
}

export interface PinnableAgentChat {
  readonly id: string;
  readonly title: string | null;
}

export interface FavouriteWithAgentChat<Chat extends PinnableAgentChat> {
  readonly memberAgentConversation?: Chat | null;
}

interface Positioned<Value> {
  readonly position: string;
  readonly value: Value;
}

const byPosition = <Value>() =>
  Order.mapInput(Order.string, ({ position }: Positioned<Value>) => position);

const firstPinned = <Value>(rows: ReadonlyArray<Positioned<Value>>) =>
  Array.map(
    Array.take(Array.sort(rows, byPosition<Value>()), TAB_BAR_PIN_GROUP_LIMIT),
    ({ value }) => value,
  );

export const pinnedCircles = <Team extends PinnableTeam>(
  memberships: ReadonlyArray<PinnableMembership & { readonly team?: Team | null }>,
) =>
  firstPinned(
    Array.filterMap(memberships, ({ pinPosition, team }) =>
      Option.all({ position: Option.fromNullable(pinPosition), value: Option.fromNullable(team) }),
    ),
  );

export const pinnedPeople = <Person extends PinnablePerson>(people: ReadonlyArray<Person>) =>
  firstPinned(
    Array.filterMap(people, (person) =>
      Option.map(Option.fromNullable(person.pinnedBy), ({ position }) => ({
        position,
        value: person,
      })),
    ),
  );

export const favouriteAgentChats = <Chat extends PinnableAgentChat>(
  favourites: ReadonlyArray<FavouriteWithAgentChat<Chat>>,
) =>
  Array.take(
    Array.filterMap(favourites, ({ memberAgentConversation }) =>
      Option.fromNullable(memberAgentConversation),
    ),
    TAB_BAR_PIN_GROUP_LIMIT,
  );

export interface PinnedGroups {
  readonly circles: ReadonlyArray<PinnableTeam>;
  readonly people: ReadonlyArray<{ readonly id: string }>;
  readonly agentChats: ReadonlyArray<PinnableAgentChat>;
}

export const pinnedEntryIds = ({ circles, people, agentChats }: PinnedGroups) => [
  ...circles.map(({ id }) => pinnedEntryId("circle", id)),
  ...people.map(({ id }) => pinnedEntryId("person", id)),
  ...agentChats.map(({ id }) => pinnedEntryId("agentChat", id)),
];
