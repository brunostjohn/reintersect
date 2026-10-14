import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { PersonSignal } from "./personSignals";

export type PeopleMember = QueryResultType<typeof queries.people.myPeople>[number];

export type EveryoneMember = QueryResultType<typeof queries.people.everyonePage>[number];

export interface EveryoneStartRow {
  readonly id: string;
  readonly sortName: string;
}

export type PeopleSignal = PersonSignal<PeopleMember>;

export type NamedPeopleSignal = PeopleSignal & {
  readonly person: PeopleMember & { readonly user: NonNullable<PeopleMember["user"]> };
};
