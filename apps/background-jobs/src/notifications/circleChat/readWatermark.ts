import { PrismaService } from "@reintersect/database";
import { Prisma as PrismaQuery } from "@reintersect/database/generatedClient";
import { chatReadThroughWhere } from "@reintersect/database/turnState";
import { Array, Effect, Option, Order } from "effect";

interface ChatStreamEntryRef {
  readonly id: string;
  readonly teamId: string;
}

export const teamMembersReadPastEntry = Effect.fn("circleChat.notifications.readPastEntry")(
  function* (entry: ChatStreamEntryRef | null | undefined) {
    const db = yield* PrismaService;

    if (entry == null) return [];

    return yield* db.teamMember.findMany({
      where: { teamId: entry.teamId, ...chatReadThroughWhere(entry.id) },
      select: { id: true, memberId: true },
    });
  },
);

interface MemberReadPastMessageOptions {
  readonly messageId: string;
  readonly memberId: string;
}

export const memberReadPastMessage = Effect.fn("circleChat.notifications.memberReadPastMessage")(
  function* ({ messageId, memberId }: MemberReadPastMessageOptions) {
    const db = yield* PrismaService;

    const entry = yield* db.circleStreamEntry
      .findUnique({ where: { messageId }, select: { id: true, teamId: true } })
      .pipe(Effect.map(Option.fromNullable));
    const reader = yield* Effect.transposeMapOption(entry, ({ id, teamId }) =>
      db.teamMember
        .findFirst({
          where: { teamId, memberId, ...chatReadThroughWhere(id) },
          select: { id: true },
        })
        .pipe(Effect.map(Option.fromNullable)),
    );

    return Option.isSome(Option.flatten(reader));
  },
);

export const holdTeamMembers = Effect.fn("circleChat.notifications.holdTeamMembers")(function* (
  teamMemberIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  yield* db.$queryRaw(
    PrismaQuery.sql`SELECT "id" FROM "TeamMember" WHERE "id" = ANY(${Array.sort(teamMemberIds, Order.string)}::text[]) ORDER BY "id" FOR SHARE`,
  );
});
