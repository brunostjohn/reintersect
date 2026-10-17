import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  teamHead,
  teamHeadSelect,
  updateTeamHead,
  updateTeamMemberReadStateMany,
} from "@reintersect/database/turnState";
import { Array, Effect, Option } from "effect";

export const settleEmptyStreamHead = Effect.fn("chatImport.chat.settleEmptyStreamHead")(function* (
  teamId: string,
) {
  const db = yield* PrismaService;

  return yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.$queryRaw(
        Prisma.sql`SELECT "id" FROM "Team" WHERE "id" = ${teamId} FOR NO KEY UPDATE`,
      );

      const team = yield* db.team.findUnique({ where: { id: teamId }, select: teamHeadSelect });
      const newest = yield* db.circleStreamEntry.findFirst({
        where: { teamId },
        orderBy: { id: "desc" },
        select: { id: true },
      });
      const head = Option.filter(
        Option.fromNullable(newest?.id),
        () => team !== null && teamHead(team).latestStreamEntryId === null,
      );

      if (Option.isNone(head)) return false;

      const unread = yield* db.teamMember.findMany({
        where: {
          teamId,
          OR: [
            { readState: { is: { chatReadEntryId: null } } },
            { readState: { is: null }, legacyChatReadEntryId: null },
          ],
        },
        select: { id: true },
      });

      yield* updateTeamHead({
        teamId,
        where: { latestStreamEntryId: null },
        data: { latestStreamEntryId: head.value },
      });
      yield* updateTeamMemberReadStateMany({
        teamMemberIds: Array.map(unread, ({ id }) => id),
        where: { chatReadEntryId: null },
        data: { chatReadEntryId: head.value },
      });

      return true;
    }),
  );
});
