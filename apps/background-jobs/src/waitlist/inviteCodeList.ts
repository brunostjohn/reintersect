import type { PageCursor } from "./cursor";
import type { ListInviteCodesRequest } from "./schemas";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Clock, Effect, Match, Option, Schema, String } from "effect";
import { paginate } from "./cursor";
import { WaitlistInvalidRequest } from "./errors";
import { INVITE_CODE_SELECT, toInviteCode } from "./inviteCodes";

const PageIds = Schema.Array(Schema.Struct({ id: Schema.String }));

const LIKE_SPECIAL_CHARACTERS = /[\\%_]/gu;

const kindCondition = (kind: ListInviteCodesRequest["kind"]) =>
  Match.value(kind).pipe(
    Match.when("admin", () => Option.some(Prisma.sql`ic."organizationId" IS NULL`)),
    Match.when("referral", () => Option.some(Prisma.sql`ic."organizationId" IS NOT NULL`)),
    Match.when("all", () => Option.none<Prisma.Sql>()),
    Match.exhaustive,
  );

const activeCondition = (now: Date) => Prisma.sql`
  ic."revokedAt" IS NULL
  AND (ic."expiresAt" IS NULL OR ic."expiresAt" > ${now}::timestamp(3))
  AND (ic."maxUses" IS NULL OR ic."useCount" < ic."maxUses")
`;

const searchCondition = (search: string | undefined) =>
  Option.map(Option.filter(Option.fromNullable(search), String.isNonEmpty), (term) => {
    const pattern = `%${term.replace(LIKE_SPECIAL_CHARACTERS, "\\$&")}%`;
    return Prisma.sql`(ic."code" ILIKE ${pattern} OR ic."note" ILIKE ${pattern} OR o."name" ILIKE ${pattern})`;
  });

const cursorCondition = ({ at, id }: PageCursor) =>
  Option.map(
    Option.fromNullable(at),
    (createdAt) => Prisma.sql`(ic."createdAt", ic."id") < (${createdAt}::timestamp(3), ${id})`,
  );

export const listInviteCodes = Effect.fn("waitlist.listInviteCodes")(function* (
  request: ListInviteCodesRequest,
) {
  const db = yield* PrismaService;

  const now = new Date(yield* Clock.currentTimeMillis);
  const after = yield* Option.match(Option.fromNullable(request.after), {
    onNone: () => Effect.succeed(Option.none<Prisma.Sql>()),
    onSome: (cursor) =>
      Option.match(cursorCondition(cursor), {
        onNone: () =>
          new WaitlistInvalidRequest({ message: "The cursor does not belong to this list." }),
        onSome: (condition) => Effect.succeed(Option.some(condition)),
      }),
  });
  const conditions = Array.getSomes([
    kindCondition(request.kind),
    Option.liftPredicate(activeCondition(now), () => !request.includeInactive),
    searchCondition(request.search),
    after,
  ]);
  const ids = yield* db
    .$queryRaw(Prisma.sql`
      SELECT ic."id"
      FROM "invite_code" AS ic
      LEFT JOIN "organization" AS o ON o."id" = ic."organizationId"
      WHERE ${Prisma.join([Prisma.sql`TRUE`, ...conditions], " AND ")}
      ORDER BY ic."createdAt" DESC, ic."id" DESC
      LIMIT ${request.limit + 1}
    `)
    .pipe(Effect.flatMap((result) => Schema.decodeUnknown(PageIds)(result).pipe(Effect.orDie)));
  const rows = yield* db.inviteCode.findMany({
    where: { id: { in: Array.map(ids, ({ id }) => id) } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: INVITE_CODE_SELECT,
  });
  const page = paginate({
    rows,
    limit: request.limit,
    keyOf: ({ createdAt, id }) => ({ at: createdAt, id }),
  });

  return { items: Array.map(page.items, toInviteCode), nextCursor: page.nextCursor };
});
