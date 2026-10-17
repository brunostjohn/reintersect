import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { CirclesAllSignal } from "@/components/circlesAll/types";
import type { Favourite } from "@/components/home/HomeFavouriteRow";
import type { NamedPeopleSignal } from "@/components/peopleAll/types";
import type { UpcomingEntry } from "./upcomingCalls";

type MyCircle = QueryResultType<typeof queries.circles.myCircles>[number];

export type HomeTeam = NonNullable<MyCircle["team"]>;

export type HomeCircleMembership = Omit<MyCircle, "team">;

type Person = QueryResultType<typeof queries.people.myPeople>[number];

export type HomePersonConversation = Person["fromConversations"][number];

export type HomeSectionKey = "upcoming" | "circles" | "external" | "people" | "favourites";

export type HomeBlockKey =
  | "warnings"
  | "chatImport"
  | "checklist"
  | "catchUp"
  | "drafts"
  | "accountLinks"
  | "offline";

export interface HomeRowTypes {
  readonly circle: { readonly teamId: string };
  readonly person: { readonly personId: string };
  readonly favourite: { readonly id: string };
  readonly call: { readonly call: { readonly id: string } };
}

export type HomeListSection = "circles" | "external" | "people";

export type HomeItem<T extends HomeRowTypes> =
  | { readonly kind: "block"; readonly key: string; readonly block: HomeBlockKey }
  | {
      readonly kind: "header";
      readonly key: string;
      readonly section: HomeSectionKey;
      readonly open: boolean;
    }
  | {
      readonly kind: "circle";
      readonly key: string;
      readonly signal: T["circle"];
    }
  | { readonly kind: "peek"; readonly key: string; readonly signal: T["circle"] }
  | { readonly kind: "person"; readonly key: string; readonly signal: T["person"] }
  | {
      readonly kind: "favourite";
      readonly key: string;
      readonly favourite: T["favourite"];
      readonly index: number;
      readonly count: number;
    }
  | { readonly kind: "favouriteReorder"; readonly key: string }
  | { readonly kind: "call"; readonly key: string; readonly entry: T["call"] }
  | {
      readonly kind: "callsMore";
      readonly key: string;
      readonly expanded: boolean;
      readonly rest: number;
    }
  | { readonly kind: "seeMore"; readonly key: string; readonly section: HomeListSection }
  | { readonly kind: "add"; readonly key: string; readonly section: "circles" | "people" }
  | {
      readonly kind: "error";
      readonly key: string;
      readonly section: "circles" | "people" | "favourites";
    }
  | { readonly kind: "empty"; readonly key: string; readonly section: "circles" | "people" };

export interface HomeCirclesInput<T extends HomeRowTypes> {
  readonly failed: boolean;
  readonly loading: boolean;
  readonly hasCircles: boolean;
  readonly pinned: ReadonlyArray<T["circle"]>;
  readonly active: ReadonlyArray<T["circle"]>;
  readonly peeks: ReadonlyArray<T["circle"]>;
}

export interface HomeExternalInput<T extends HomeRowTypes> {
  readonly shown: boolean;
  readonly top: ReadonlyArray<T["circle"]>;
  readonly seeAll: boolean;
}

export interface HomePeopleInput<T extends HomeRowTypes> {
  readonly failed: boolean;
  readonly loading: boolean;
  readonly hasPeople: boolean;
  readonly pinned: ReadonlyArray<T["person"]>;
  readonly active: ReadonlyArray<T["person"]>;
}

export type HomeBodyInput<T extends HomeRowTypes> =
  | { readonly state: "cold"; readonly offline: boolean }
  | {
      readonly state: "ready";
      readonly circles: HomeCirclesInput<T>;
      readonly external: HomeExternalInput<T>;
      readonly people: HomePeopleInput<T>;
    };

export interface HomeItemsInput<T extends HomeRowTypes> {
  readonly chatEnabled: boolean;
  readonly isAdminOrOwner: boolean;
  readonly collapsed: ReadonlySet<HomeSectionKey>;
  readonly upcoming: { readonly calls: ReadonlyArray<T["call"]>; readonly expanded: boolean };
  readonly favourites: {
    readonly rows: ReadonlyArray<T["favourite"]>;
    readonly failed: boolean;
    readonly editing: boolean;
  };
  readonly body: HomeBodyInput<T>;
}

export interface HomeAppRows extends HomeRowTypes {
  readonly circle: CirclesAllSignal;
  readonly person: NamedPeopleSignal;
  readonly favourite: Favourite;
  readonly call: UpcomingEntry;
}

export type HomeAppItem = HomeItem<HomeAppRows>;
