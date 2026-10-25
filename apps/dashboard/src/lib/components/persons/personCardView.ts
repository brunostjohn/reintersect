import type {
  PersonByIdResult,
  PersonMergeSuggestionsResult,
  PersonPromisesResult,
} from "@reintersect/zero";
import type { ChatAuthor } from "$lib/components/circleChat/types";
import type {
  ExternalPromiseSource,
  ExternalWaitCardSource,
  ExternalWaitSource,
  PersonCardPerson,
  PersonEncounter,
  PersonMergeView,
  PersonPromiseView,
  PersonWaitView,
} from "./types";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { emailDomainOf } from "@reintersect/effect/schema";
import { Array, Option, Order, pipe, String } from "effect";

export const MET_IN_PREVIEW = 5;

type PersonRow = NonNullable<PersonByIdResult>;

interface PromiseViewOptions {
  readonly rows: PersonPromisesResult;
  readonly ownerName: string;
}

interface WaitAuthorOptions {
  readonly personId: string;
  readonly name: string;
  readonly probable: boolean;
}

const companyOf = (row: Pick<PersonRow, "domain" | "email">) =>
  pipe(
    Option.fromNullable(row.domain),
    Option.orElse(() => Option.flatMap(Option.fromNullable(row.email), emailDomainOf)),
    Option.getOrNull,
  );

const nonEmptyTitle = (title: string | null | undefined) =>
  pipe(
    Option.fromNullable(title),
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
    Option.getOrNull,
  );

export const personCardPerson = (row: PersonRow): PersonCardPerson => ({
  personId: row.id,
  name: row.name,
  kind: row.kind,
  memberId: row.memberId ?? null,
  company: row.kind === "external" ? companyOf(row) : null,
  user: row.member?.user ?? null,
});

export const personMergeViews = (rows: PersonMergeSuggestionsResult, personId: string) =>
  Array.filterMap(rows, (row) => {
    const other = row.personAId === personId ? row.personB : row.personA;

    return pipe(
      Option.fromNullable(other),
      Option.map(
        (person): PersonMergeView => ({
          id: row.id,
          otherPersonId: person.id,
          otherName: person.name,
          reason: row.reason,
        }),
      ),
    );
  });

const owedToName = (row: Pick<ExternalPromiseSource, "owedTo">) =>
  pipe(
    Option.fromNullable(row.owedTo?.user),
    Option.map((user) => userDisplayName(user, "")),
    Option.filter(String.isNonEmpty),
    Option.getOrNull,
  );

const promiseView = (row: ExternalPromiseSource, ownerName: string): PersonPromiseView => ({
  id: row.id,
  personId: row.personId,
  ownerName,
  text: row.text,
  dueAt: row.dueAt ?? null,
  owedToName: owedToName(row),
  probable: row.probable,
});

export const personPromiseViews = ({ rows, ownerName }: PromiseViewOptions) =>
  Array.map(
    Array.filter(rows, ({ status }) => status === "open"),
    (row) => promiseView(row, ownerName),
  );

export const externalPromiseView = (row: ExternalPromiseSource) =>
  Option.map(Option.fromNullable(row.person), (person) => promiseView(row, person.name));

export const externalPromiseViews = (rows: ReadonlyArray<ExternalPromiseSource>) =>
  Array.filterMap(rows, externalPromiseView);

export const externalWaitViews = (
  rows: ReadonlyArray<ExternalWaitSource>,
  conversationTitle: string | null = null,
) =>
  Array.filterMap(rows, (row) =>
    pipe(
      Option.fromNullable(row.person),
      Option.filter((person) => person.kind === "external"),
      Option.map(
        (person): PersonWaitView => ({
          id: row.id,
          personId: person.id,
          name: person.name,
          why: row.why,
          since: row.since,
          conversationTitle,
          probable: row.probable,
        }),
      ),
    ),
  );

export const personWaitViews = (cards: ReadonlyArray<ExternalWaitCardSource>) =>
  Array.flatMap(cards, (card) =>
    externalWaitViews(card.externalWaits, nonEmptyTitle(card.titleText)),
  );

export const externalWaitAuthor = ({
  personId,
  name,
  probable,
}: WaitAuthorOptions): ChatAuthor => ({
  actorId: `person:${personId}`,
  name,
  shortName: name,
  identity: {
    kind: "external",
    id: personId,
    name,
    subtitle: null,
    avatarId: personId,
    avatar: { kind: "initials" },
    workspaceName: null,
    peerKind: null,
    href: undefined,
  },
  isViewer: false,
  personId,
  probable,
});

export const withExternalWaitAuthors = (
  waitingOn: ReadonlyArray<ChatAuthor>,
  waits: ReadonlyArray<PersonWaitView>,
) => {
  const waitAuthors = Array.map(waits, externalWaitAuthor);

  return Array.dedupeWith(
    [...waitingOn, ...waitAuthors],
    (first, second) => first.actorId === second.actorId,
  );
};

const newestFirst = Order.reverse(Order.mapInput(Order.number, ({ at }: PersonEncounter) => at));

export const sortEncounters = (encounters: ReadonlyArray<PersonEncounter>) =>
  Array.sort(encounters, newestFirst);
