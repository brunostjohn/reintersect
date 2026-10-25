import type { ListProspectCirclesRequest } from "./schemas";
import { type Prisma, PrismaService } from "@reintersect/database";
import { Array, Effect, Match, Option, String } from "effect";
import { paginate } from "./cursor";
import { WaitlistInvalidRequest } from "./errors";
import { homeOrganization, PROSPECT_CIRCLE_SELECT, toProspectCircle } from "./prospectCircleRows";

const statusWhere = (status: ListProspectCirclesRequest["status"]) =>
  Match.value(status).pipe(
    Match.withReturnType<Prisma.TeamWhereInput>(),
    Match.when("open", () => ({ connectPeer: { is: null } })),
    Match.when("connected", () => ({ connectPeer: { isNot: null } })),
    Match.when("all", () => ({})),
    Match.exhaustive,
  );

const searchWhere = (search: string | undefined): Prisma.TeamWhereInput =>
  Option.match(Option.filter(Option.fromNullable(search), String.isNonEmpty), {
    onNone: () => ({}),
    onSome: (term) => ({
      OR: [
        { name: { contains: term, mode: "insensitive" } },
        { slug: { contains: term, mode: "insensitive" } },
        { prospectCircle: { is: { email: { contains: term, mode: "insensitive" } } } },
        { prospectCircle: { is: { domain: { contains: term, mode: "insensitive" } } } },
      ],
    }),
  });

export const listProspectCircles = Effect.fn("waitlist.listProspectCircles")(function* (
  request: ListProspectCirclesRequest,
) {
  const db = yield* PrismaService;

  const orgId = yield* homeOrganization;
  const after = yield* Option.match(Option.fromNullable(request.after), {
    onNone: () => Effect.succeed<Prisma.TeamWhereInput>({}),
    onSome: ({ at, id }) =>
      Option.match(Option.fromNullable(at), {
        onNone: () =>
          new WaitlistInvalidRequest({ message: "The cursor does not belong to this list." }),
        onSome: (createdAt) =>
          Effect.succeed<Prisma.TeamWhereInput>({
            OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: id } }],
          }),
      }),
  });
  const rows = yield* db.team.findMany({
    where: {
      AND: [
        { orgId, external: true },
        statusWhere(request.status),
        searchWhere(request.search),
        after,
      ],
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: PROSPECT_CIRCLE_SELECT,
    take: request.limit + 1,
  });
  const page = paginate({
    rows,
    limit: request.limit,
    keyOf: ({ createdAt, id }) => ({ at: createdAt, id }),
  });

  return { items: Array.map(page.items, toProspectCircle), nextCursor: page.nextCursor };
});
