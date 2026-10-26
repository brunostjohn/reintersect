import type { QueryResultType } from "@reintersect/database/zero";
import type { SessionCtx } from "#helpers/index";
import { NEEDS_YOU_COUNT_CAP, UNRENDERED_ACTIVITY_SUBJECT_KINDS } from "@reintersect/effect/schema";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { PaginationDir, withActivityItemContext } from "#helpers/index";

export const ACTIVITY_PAGE_SIZE = 30;

const VISIBLE_STATES = ["new", "seen"] as const;

const NeedsYouCursor = Schema.NullOr(
  Schema.Struct({ id: Schema.String, urgency: Schema.Number, reasonAt: Schema.Number }),
);

const WorthKnowingCursor = Schema.NullOr(
  Schema.Struct({ id: Schema.String, lastEventAt: Schema.Number }),
);

const ListCursor = WorthKnowingCursor;

const pageArgs = <A, I>(cursor: Schema.Schema<A, I>) =>
  Schema.Struct({
    limit: Schema.Number,
    dir: PaginationDir,
    start: Schema.optional(cursor),
    excludeIds: Schema.optional(Schema.Array(Schema.String)),
  });

const myItems = (ctx: SessionCtx) => builder.activityItem.where("memberId", "=", ctx.memberId);

const deployedItems = (ctx: SessionCtx) =>
  myItems(ctx).where("subjectKind", "NOT IN", [...UNRENDERED_ACTIVITY_SUBJECT_KINDS]);

const myListedItems = (ctx: SessionCtx) =>
  myItems(ctx)
    .where("deletedAt", "IS", null)
    .where("snoozedUntil", "IS", null)
    .where("snoozeUntilReply", "=", false);

export const activityQueries = {
  list: defineQuery(
    Schema.Struct({
      limit: Schema.Number,
      dir: PaginationDir,
      start: Schema.optional(ListCursor),
      unread: Schema.optional(Schema.Boolean),
    }),
    ({ args: { limit, dir, start, unread }, ctx }) => {
      const order = dir === "forward" ? "asc" : "desc";
      const listed = unread ? myListedItems(ctx).where("unread", "=", true) : myListedItems(ctx);
      const ordered = withActivityItemContext(ctx)(
        listed.orderBy("lastEventAt", order).orderBy("id", order).limit(limit),
      );

      return start ? ordered.start(start) : ordered;
    },
  ),
  unreadCount: defineQuery(Schema.Undefined, ({ ctx }) =>
    myListedItems(ctx)
      .where("unread", "=", true)
      .orderBy("lastEventAt", "desc")
      .limit(NEEDS_YOU_COUNT_CAP),
  ),
  openRequestCount: defineQuery(Schema.Undefined, ({ ctx }) =>
    myListedItems(ctx)
      .where("hasOpenRequest", "=", true)
      .orderBy("lastEventAt", "desc")
      .limit(NEEDS_YOU_COUNT_CAP),
  ),
  needsYou: defineQuery(
    pageArgs(NeedsYouCursor),
    ({ args: { limit, dir, start, excludeIds }, ctx }) => {
      const order = dir === "forward" ? "asc" : "desc";
      const ordered = withActivityItemContext(ctx)(
        deployedItems(ctx)
          .where("tier", "=", "needsYou")
          .where("state", "IN", [...VISIBLE_STATES])
          .orderBy("urgency", order)
          .orderBy("reasonAt", order)
          .orderBy("id", order)
          .limit(limit),
      );

      const filtered = excludeIds?.length ? ordered.where("id", "NOT IN", excludeIds) : ordered;

      return start ? filtered.start(start) : filtered;
    },
  ),
  worthKnowing: defineQuery(
    Schema.extend(pageArgs(WorthKnowingCursor), Schema.Struct({ keepSeenSince: Schema.Number })),
    ({ args: { limit, dir, start, keepSeenSince, excludeIds }, ctx }) => {
      const order = dir === "forward" ? "asc" : "desc";
      const ordered = withActivityItemContext(ctx)(
        deployedItems(ctx)
          .where("tier", "=", "worthKnowing")
          .where(({ and, cmp, or }) =>
            or(
              cmp("state", "=", "new"),
              and(cmp("state", "=", "seen"), cmp("seenAt", ">=", keepSeenSince)),
            ),
          )
          .orderBy("lastEventAt", order)
          .orderBy("id", order)
          .limit(limit),
      );

      const filtered = excludeIds?.length ? ordered.where("id", "NOT IN", excludeIds) : ordered;

      return start ? filtered.start(start) : filtered;
    },
  ),
  retained: defineQuery(Schema.Struct({ ids: Schema.Array(Schema.String) }), ({ args, ctx }) =>
    withActivityItemContext(ctx)(myItems(ctx).where("id", "IN", args.ids)),
  ),
  bulkAction: defineQuery(Schema.Struct({ id: Schema.String }), ({ args: { id }, ctx }) =>
    builder.activityBulkAction.where("id", "=", id).where("memberId", "=", ctx.memberId).one(),
  ),
  row: defineQuery(Schema.Struct({ id: Schema.String }), ({ args: { id }, ctx }) =>
    withActivityItemContext(ctx)(myItems(ctx).where("id", "=", id)).one(),
  ),
  rowBySubject: defineQuery(Schema.Struct({ subjectKey: Schema.String }), ({ args, ctx }) =>
    withActivityItemContext(ctx)(myItems(ctx).where("subjectKey", "=", args.subjectKey)).one(),
  ),
  byId: defineQuery(Schema.Struct({ id: Schema.String }), ({ args: { id }, ctx }) =>
    withActivityItemContext(ctx)(deployedItems(ctx).where("id", "=", id)).one(),
  ),
  bySubject: defineQuery(Schema.Struct({ subjectKey: Schema.String }), ({ args, ctx }) =>
    withActivityItemContext(ctx)(
      deployedItems(ctx).where("subjectKey", "=", args.subjectKey),
    ).one(),
  ),
  needsYouCount: defineQuery(Schema.Undefined, ({ ctx }) =>
    deployedItems(ctx)
      .where("tier", "=", "needsYou")
      .where("state", "IN", [...VISIBLE_STATES])
      .orderBy("reasonAt", "desc")
      .limit(NEEDS_YOU_COUNT_CAP),
  ),
  snoozed: defineQuery(Schema.Undefined, ({ ctx }) =>
    withActivityItemContext(ctx)(
      deployedItems(ctx).where("state", "=", "snoozed").orderBy("snoozedUntil", "asc"),
    ).limit(NEEDS_YOU_COUNT_CAP),
  ),
};

export type ActivityItemRow = QueryResultType<typeof activityQueries.list>[number];
export type ActivityItemByIdRow = NonNullable<QueryResultType<typeof activityQueries.row>>;
export type ActivityNeedsYouCountRow = QueryResultType<
  typeof activityQueries.needsYouCount
>[number];
