import type { MemberPromiseSource } from "@reintersect/database/zero";
import type {
  PromiseCitedRef,
  PromiseMachineChange,
  PromiseMachineSource,
} from "@/components/chat/model/promises";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Array, Match, Option, pipe } from "effect";

const partnerOf = (row: PromiseMachineSource, viewerId: string) =>
  row.ownerMemberId === viewerId
    ? Option.map(Array.head(row.counterparts), ({ memberId }) => memberId)
    : Option.some(row.ownerMemberId);

interface CitedRefOptions {
  readonly row: PromiseMachineSource;
  readonly source: MemberPromiseSource;
  readonly messageId: string;
  readonly viewerId: string;
}

const citedRef = ({ row, source, messageId, viewerId }: CitedRefOptions) =>
  Match.value(source).pipe(
    Match.when("dm", () =>
      Option.map(
        partnerOf(row, viewerId),
        (personId): PromiseCitedRef => ({ source: "dm", messageId, personId }),
      ),
    ),
    Match.when("circleChat", () =>
      Option.some<PromiseCitedRef>({ source: "circleChat", messageId }),
    ),
    Match.when("call", () => Option.none<PromiseCitedRef>()),
    Match.exhaustive,
  );

const evidenceRef = (row: PromiseMachineSource, viewerId: string) =>
  pipe(
    Option.all({
      source: Option.fromNullable(row.closedEvidenceSource),
      messageId: Option.fromNullable(row.closedEvidenceMessageId),
    }),
    Option.flatMap((evidence) => citedRef({ ...evidence, row, viewerId })),
    Option.getOrNull,
  );

const ownLineRef = (row: PromiseMachineSource, viewerId: string) =>
  pipe(
    Option.fromNullable(row.dmMessageId),
    Option.flatMap((messageId) => citedRef({ row, source: "dm", messageId, viewerId })),
    Option.orElse(() =>
      Option.map(
        Option.fromNullable(row.chatMessageId),
        (messageId): PromiseCitedRef => ({ source: "circleChat", messageId }),
      ),
    ),
    Option.getOrNull,
  );

export const isClosedByReintersect = ({
  status,
  statusChangedById,
}: Pick<PromiseMachineSource, "status" | "statusChangedById">) =>
  statusChangedById === CIRCLE_AGENT_ACTOR_ID && (status === "done" || status === "dropped");

const closedChange = (row: PromiseMachineSource, viewerId: string) =>
  pipe(
    Option.fromNullable(row.statusChangedAt),
    Option.filter(() => isClosedByReintersect(row)),
    Option.map((at): PromiseMachineChange => {
      const cited = evidenceRef(row, viewerId);

      return row.status === "done"
        ? { kind: "done", at, cited }
        : { kind: "removed", at, cited, reason: row.closedKind };
    }),
  );

const movedChange = (row: PromiseMachineSource, viewerId: string) =>
  pipe(
    Option.fromNullable(row.movedAt),
    Option.filter(() => row.status === "open" && row.movedFromDueAt !== row.dueAt),
    Option.map(
      (at): PromiseMachineChange => ({
        kind: "moved",
        at,
        cited: ownLineRef(row, viewerId),
        fromDueAt: row.movedFromDueAt,
      }),
    ),
  );

export const promiseMachineChange = (row: PromiseMachineSource, viewerId: string) =>
  pipe(
    closedChange(row, viewerId),
    Option.orElse(() => movedChange(row, viewerId)),
    Option.getOrNull,
  );

export const canReopenPromise = (
  { ownerMemberId, counterparts }: Pick<PromiseMachineSource, "ownerMemberId" | "counterparts">,
  viewerId: string,
) =>
  ownerMemberId === viewerId || Array.some(counterparts, ({ memberId }) => memberId === viewerId);

export const closedChangeOf = (change: PromiseMachineChange | null) =>
  change === null || change.kind === "moved" ? null : change;

export const movedChangeOf = (change: PromiseMachineChange | null) =>
  change?.kind === "moved" ? change : null;
