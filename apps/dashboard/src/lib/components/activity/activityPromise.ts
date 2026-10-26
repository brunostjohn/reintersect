import type { MemberPromiseSource } from "@reintersect/database/zero";
import type { PromiseLinkSource } from "$lib/components/dms/promises/promiseHref";
import type {
  PromiseDoneChange,
  PromiseMachineSource,
  PromiseRemovedChange,
} from "$lib/components/dms/promises/promiseMachine";
import type { PromiseState } from "$lib/components/dms/promises/promises";
import type { ActivityActorRow } from "./activityEntry";
import type { ActivityPersonView } from "./types";
import { Array, Option, pipe } from "effect";
import { promiseHref } from "$lib/components/dms/promises/promiseHref";
import { closedChangeOf, promiseMachineChange } from "$lib/components/dms/promises/promiseMachine";
import { activityPersonOf } from "./activityEntry";

interface PromiseCounterpartRow {
  readonly memberId: string;
  readonly member?: ActivityActorRow | null | undefined;
}

export interface ActivityPromiseSource extends PromiseMachineSource, PromiseLinkSource {
  readonly id: string;
  readonly text: string;
  readonly probable: boolean;
  readonly pairMemberAId: string | null;
  readonly pairMemberBId: string | null;
  readonly owner?: ActivityActorRow | null | undefined;
  readonly counterparts: ReadonlyArray<PromiseCounterpartRow>;
  readonly team?: { readonly slug: string } | null | undefined;
}

export type ActivityPromiseOrigin =
  | { readonly kind: "dm"; readonly personId: string; readonly messageId: string }
  | { readonly kind: "circleChat"; readonly teamId: string; readonly messageId: string }
  | { readonly kind: "call"; readonly callId: string };

export interface ActivityPromiseView {
  readonly id: string;
  readonly text: string;
  readonly state: PromiseState;
  readonly mine: boolean;
  readonly dueAt: number | null;
  readonly owner: ActivityPersonView | null;
  readonly to: ReadonlyArray<ActivityPersonView>;
  readonly source: MemberPromiseSource;
  readonly href: string | null;
  readonly closedByReintersect: PromiseDoneChange | PromiseRemovedChange | null;
  readonly probable: boolean;
  readonly origin: ActivityPromiseOrigin | null;
}

const personOf = (member: ActivityActorRow | null | undefined) =>
  Option.flatMap(Option.fromNullable(member), activityPersonOf);

const partnerOf = ({ pairMemberAId, pairMemberBId }: ActivityPromiseSource, viewerId: string) =>
  pipe(
    Array.findFirst(
      Array.filterMap([pairMemberAId, pairMemberBId], Option.fromNullable),
      (memberId) => memberId !== viewerId,
    ),
    Option.getOrNull,
  );

const originOf = (row: ActivityPromiseSource, viewerId: string): ActivityPromiseOrigin | null => {
  const partner = partnerOf(row, viewerId);

  if (row.source === "dm" && row.dmMessageId !== null && partner !== null) {
    return { kind: "dm", personId: partner, messageId: row.dmMessageId };
  }
  if (row.source === "circleChat" && row.chatMessageId !== null && row.teamId !== null) {
    return { kind: "circleChat", teamId: row.teamId, messageId: row.chatMessageId };
  }

  return row.callId === null ? null : { kind: "call", callId: row.callId };
};

export const activityPromiseOf = (
  row: ActivityPromiseSource,
  viewerId: string,
): ActivityPromiseView => ({
  id: row.id,
  text: row.text,
  state: row.status === "done" || row.status === "dropped" ? row.status : "open",
  mine: row.ownerMemberId === viewerId,
  dueAt: row.dueAt,
  owner: Option.getOrNull(personOf(row.owner)),
  to: Array.filterMap(row.counterparts, ({ member }) => personOf(member)),
  source: row.source,
  href: promiseHref(row, {
    partnerId: partnerOf(row, viewerId),
    teamSlug: row.team?.slug ?? null,
  }),
  closedByReintersect: closedChangeOf(promiseMachineChange(row, viewerId)),
  probable: row.probable,
  origin: originOf(row, viewerId),
});
