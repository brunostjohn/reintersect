import type { ListWaitlistRequest } from "./schemas";
import type { WaitlistOrder } from "./types";
import { type Prisma, PrismaService } from "@reintersect/database";
import { Array, Effect, Option, String } from "effect";
import { paginate } from "./cursor";
import { ENTRY_SELECT, toEntry } from "./entries";
import { WaitlistInvalidRequest } from "./errors";

const WAITLIST_ORDERS: Record<ListWaitlistRequest["status"], WaitlistOrder> = {
  waiting: {
    where: { accepted: false },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    keyOf: ({ createdAt, id }) => ({ at: createdAt, id }),
    after: ({ at, id }) =>
      Option.map(Option.fromNullable(at), (createdAt) => ({
        OR: [{ createdAt: { gt: createdAt } }, { createdAt, id: { gt: id } }],
      })),
  },
  approved: {
    where: { accepted: true },
    orderBy: [{ acceptedAt: { sort: "desc", nulls: "last" } }, { id: "desc" }],
    keyOf: ({ acceptedAt, id }) => ({ at: acceptedAt, id }),
    after: ({ at, id }) =>
      Option.some(
        Option.match(Option.fromNullable(at), {
          onNone: () => ({ acceptedAt: null, id: { lt: id } }),
          onSome: (acceptedAt) => ({
            OR: [
              { acceptedAt: { lt: acceptedAt } },
              { acceptedAt, id: { lt: id } },
              { acceptedAt: null },
            ],
          }),
        }),
      ),
  },
  all: {
    where: {},
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    keyOf: ({ createdAt, id }) => ({ at: createdAt, id }),
    after: ({ at, id }) =>
      Option.map(Option.fromNullable(at), (createdAt) => ({
        OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: id } }],
      })),
  },
};

const searchWhere = (search: string | undefined): Prisma.WaitlistWhereInput =>
  Option.match(Option.filter(Option.fromNullable(search), String.isNonEmpty), {
    onNone: () => ({}),
    onSome: (term) => ({
      OR: [
        { email: { contains: term, mode: "insensitive" } },
        { name: { contains: term, mode: "insensitive" } },
      ],
    }),
  });

export const listWaitlist = Effect.fn("waitlist.list")(function* (request: ListWaitlistRequest) {
  const db = yield* PrismaService;

  const order = WAITLIST_ORDERS[request.status];
  const after = yield* Option.match(Option.fromNullable(request.after), {
    onNone: () => Effect.succeed<Prisma.WaitlistWhereInput>({}),
    onSome: (cursor) =>
      Option.match(order.after(cursor), {
        onNone: () =>
          new WaitlistInvalidRequest({ message: "The cursor does not belong to this list." }),
        onSome: Effect.succeed,
      }),
  });
  const rows = yield* db.waitlist.findMany({
    where: { AND: [order.where, searchWhere(request.search), after] },
    orderBy: order.orderBy,
    select: ENTRY_SELECT,
    take: request.limit + 1,
  });
  const page = paginate({ rows, limit: request.limit, keyOf: order.keyOf });

  return { items: Array.map(page.items, toEntry), nextCursor: page.nextCursor };
});
