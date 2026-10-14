import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Option, Schema } from "effect";

const HeadRows = Schema.Array(
  Schema.Struct({
    latestStreamEntryId: Schema.NullOr(Schema.String),
    newestEntryId: Schema.NullOr(Schema.String),
  }),
);

export const settleEmptyStreamHead = Effect.fn("chatImport.chat.settleEmptyStreamHead")(function* (
  teamId: string,
) {
  const db = yield* PrismaService;

  return yield* db.$transaction(
    Effect.gen(function* () {
      const rows = yield* db
        .$queryRaw(
          Prisma.sql`
            SELECT t."latestStreamEntryId",
              (SELECT max(e."id") FROM "CircleStreamEntry" e WHERE e."teamId" = t."id") AS "newestEntryId"
            FROM "Team" t
            WHERE t."id" = ${teamId}
            FOR NO KEY UPDATE OF t
          `,
        )
        .pipe(Effect.flatMap((found) => Schema.decodeUnknown(HeadRows)(found).pipe(Effect.orDie)));
      const head = Option.flatMap(Array.head(rows), ({ latestStreamEntryId, newestEntryId }) =>
        Option.filter(Option.fromNullable(newestEntryId), () => latestStreamEntryId === null),
      );

      if (Option.isNone(head)) return false;

      yield* db.team.update({
        where: { id: teamId },
        data: { latestStreamEntryId: head.value },
      });
      yield* db.teamMember.updateMany({
        where: { teamId, chatReadEntryId: null },
        data: { chatReadEntryId: head.value },
      });

      return true;
    }),
  );
});
