import type {
  ChatMessage,
  ConversationCard,
  People,
  StatusSet,
} from "@reintersect/chat-structuring/contract";
import type { StructuringMessage } from "#circleChat/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Option, Record } from "effect";
import { userDisplayName } from "./messages.ts";

const DISPLAY_NAME_MAX = 120;

export interface PeopleSources {
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly cards: ReadonlyArray<ConversationCard>;
}

const messagePeople = ({ authorId, mentions }: ChatMessage) => [authorId, ...mentions];

const cardPeople = (card: ConversationCard) => [
  ...Array.map(card.participants, ({ id }) => id),
  ...card.waitingOn,
  ...Array.flatMap(card.openQuestions, ({ askedBy, addressedTo }) => [askedBy, ...addressedTo]),
  ...Array.flatMap(card.lastMessages, messagePeople),
];

export const referencedPeople = ({ messages, cards }: PeopleSources) =>
  Array.dedupe([...Array.flatMap(messages, messagePeople), ...Array.flatMap(cards, cardPeople)]);

export const peopleName = (name: string) =>
  Option.liftPredicate(
    Array.join(Array.take(Array.fromIterable(name.trim()), DISPLAY_NAME_MAX), ""),
    (trimmed) => trimmed !== "",
  );

export const pickPeople = (people: People, ids: ReadonlyArray<string>): People =>
  Record.fromEntries(
    Array.filterMap(Array.dedupe(ids), (id) =>
      Option.map(Option.fromNullable(people[id]), (name) => [id, name] as const),
    ),
  );

export interface LoadPeopleOptions {
  readonly rows: ReadonlyArray<StructuringMessage>;
  readonly ids: ReadonlyArray<string>;
}

export const loadPeople = Effect.fn("circleChat.load.people")(function* ({
  rows,
  ids,
}: LoadPeopleOptions) {
  const db = yield* PrismaService;

  const authors = Array.map(
    rows,
    ({ message, authorName }) => [message.authorId, authorName] as const,
  );
  const known = HashSet.fromIterable(Array.map(authors, ([id]) => id));
  const missing = Array.filter(Array.dedupe(ids), (id) => !HashSet.has(known, id));
  const members = Array.isNonEmptyReadonlyArray(missing)
    ? yield* db.member.findMany({
        where: { id: { in: missing } },
        select: { id: true, user: { select: { name: true, firstName: true, lastName: true } } },
      })
    : [];
  const resolved = Record.fromEntries(
    Array.filterMap(
      [
        ...authors,
        ...Array.filterMap(members, ({ id, user }) =>
          Option.map(userDisplayName(user), (name) => [id, name] as const),
        ),
      ],
      ([id, name]) => Option.map(peopleName(name), (trimmed) => [id, trimmed] as const),
    ),
  );

  return pickPeople(resolved, ids);
});

export const loadStatusSet = Effect.fn("circleChat.load.statuses")(function* (teamId: string) {
  const db = yield* PrismaService;

  const rows = yield* db.circleStatus.findMany({
    where: { teamId, state: "active" },
    orderBy: [{ position: "asc" }, { id: "asc" }],
    select: { id: true, label: true, phase: true },
  });

  return Option.map(
    Option.liftPredicate(rows, Array.isNonEmptyArray),
    (statuses): StatusSet => ({ statuses }),
  );
});
