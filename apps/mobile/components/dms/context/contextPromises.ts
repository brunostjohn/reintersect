import type { MemberPromiseSource } from "@reintersect/database/zero";
import type {
  PromiseSource as ChatPromiseSource,
  PromiseCitedRef,
} from "@/components/chat/model/promises";
import type { ContextPromise } from "./types";
import {
  callCardPath,
  chatMessagePath,
  dmCallRecapPath,
  formatMessagePermalinkHash,
  personPath,
} from "@reintersect/effect/schema";
import { Array, Match, Option, Order, pipe } from "effect";
import { canReopenPromise, promiseMachineChange } from "@/components/chat/extras/promiseMachine";
import { memberAuthor } from "@/components/chat/model/rowLabels";

export interface PromiseSource extends ChatPromiseSource {
  readonly createdAt: number;
  readonly source: MemberPromiseSource;
  readonly callId: string | null;
  readonly teamId: string | null;
  readonly postId: string | null;
  readonly probable: boolean;
}

export interface PromiseContext {
  readonly viewerId: string;
  readonly partnerId: string;
  readonly circleSlugs: ReadonlyMap<string, string>;
}

interface PromisePlace {
  readonly partnerId: string;
  readonly teamSlug: Option.Option<string>;
}

const dmMessageHref = (personId: string, messageId: string) =>
  `${personPath({ personId })}${formatMessagePermalinkHash(messageId)}`;

export const promiseHref = (row: PromiseSource, { partnerId, teamSlug }: PromisePlace) =>
  Match.value(row.source).pipe(
    Match.when("dm", () =>
      Option.map(Option.fromNullable(row.dmMessageId), (messageId) =>
        dmMessageHref(partnerId, messageId),
      ),
    ),
    Match.when("circleChat", () =>
      Option.map(
        Option.all({ messageId: Option.fromNullable(row.chatMessageId), teamSlug }),
        chatMessagePath,
      ),
    ),
    Match.when("call", () =>
      Option.flatMap(Option.fromNullable(row.callId), (callId) =>
        row.teamId === null
          ? Option.some(dmCallRecapPath({ personId: partnerId, callId }))
          : Option.map(
              Option.all({ postId: Option.fromNullable(row.postId), teamSlug }),
              (conversation) => callCardPath({ ...conversation, callId }),
            ),
      ),
    ),
    Match.exhaustive,
    Option.getOrNull,
  );

const circleSlugOf = (teamId: string | null, { circleSlugs }: PromiseContext) =>
  Option.flatMap(Option.fromNullable(teamId), (id) => Option.fromNullable(circleSlugs.get(id)));

const citedLineHref = (cited: PromiseCitedRef, teamSlug: Option.Option<string>) =>
  cited.source === "dm"
    ? Option.some(dmMessageHref(cited.personId, cited.messageId))
    : Option.map(teamSlug, (slug) =>
        chatMessagePath({ messageId: cited.messageId, teamSlug: slug }),
      );

const contextPromise = (row: PromiseSource, context: PromiseContext): ContextPromise => {
  const machine = promiseMachineChange(row, context.viewerId);
  const teamSlug = circleSlugOf(row.teamId, context);

  return {
    id: row.id,
    text: row.text,
    owner: memberAuthor(row.owner, { memberId: row.ownerMemberId, viewerId: context.viewerId }),
    mine: row.ownerMemberId === context.viewerId,
    dueAt: row.dueAt,
    href: promiseHref(row, { partnerId: context.partnerId, teamSlug }),
    state: row.status === "done" || row.status === "dropped" ? row.status : "open",
    machine,
    citedHref: pipe(
      Option.fromNullable(machine?.cited),
      Option.flatMap((cited) => citedLineHref(cited, teamSlug)),
      Option.getOrNull,
    ),
    canReopen: canReopenPromise(row, context.viewerId),
    probable: row.probable,
  };
};

const BY_DUE = Order.mapInput(
  Order.number,
  ({ dueAt }: PromiseSource) => dueAt ?? Number.POSITIVE_INFINITY,
);

const BY_CREATED = Order.mapInput(Order.number, ({ createdAt }: PromiseSource) => createdAt);

export const contextPromises = (rows: ReadonlyArray<PromiseSource>, context: PromiseContext) =>
  pipe(
    rows,
    Array.sort(Order.combine(BY_DUE, BY_CREATED)),
    Array.map((row) => contextPromise(row, context)),
  );
