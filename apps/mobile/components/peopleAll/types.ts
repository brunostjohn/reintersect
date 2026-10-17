import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { PersonRowLine } from "./peopleAllRows";
import type { PeopleSectionKey } from "./personRanking";
import type { PersonSignal } from "./personSignals";

export type PeopleMember = QueryResultType<typeof queries.people.myPeople>[number];

export type EveryoneMember = QueryResultType<typeof queries.people.everyonePage>[number];

export type PeopleSignal = PersonSignal<PeopleMember>;

export type NamedPeopleSignal = PeopleSignal & {
  readonly person: PeopleMember & { readonly user: NonNullable<PeopleMember["user"]> };
};

export interface PersonEntry<S extends PersonSignal = NamedPeopleSignal> {
  readonly signal: S;
  readonly line: PersonRowLine;
}

export type PeopleAllItem<S extends PersonSignal = NamedPeopleSignal> =
  | {
      readonly kind: "header";
      readonly key: string;
      readonly section: PeopleSectionKey;
      readonly count: string | null;
      readonly quiet: { readonly expanded: boolean; readonly count: number } | null;
    }
  | {
      readonly kind: "person";
      readonly key: string;
      readonly section: PeopleSectionKey;
      readonly entry: PersonEntry<S>;
    }
  | { readonly kind: "everyoneFailed"; readonly key: string }
  | { readonly kind: "noResults"; readonly key: string }
  | { readonly kind: "placeholder"; readonly key: string };
