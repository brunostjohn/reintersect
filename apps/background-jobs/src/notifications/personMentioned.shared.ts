import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";

interface LoadMentionPeopleOptions {
  actorId?: string;
  mentionedMemberId: string;
}

export const loadMentionPeople = Effect.fn("PersonMentioned.loadPeople")(function* ({
  actorId,
  mentionedMemberId,
}: LoadMentionPeopleOptions) {
  const db = yield* PrismaService;
  return yield* Effect.all(
    {
      actor: db.member.findUniqueOrThrow({ where: { id: actorId }, include: { user: true } }),
      recipient: db.member.findUniqueOrThrow({
        where: { id: mentionedMemberId },
        include: { user: true },
      }),
    },
    { concurrency: "unbounded" },
  );
});
