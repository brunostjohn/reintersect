import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { inline, notificationText, text } from "#lib/notifications/notificationText";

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

export const personMentionSubject = (lead: string, postTitle: JSONContent) =>
  notificationText([text(`${lead} “`), inline(postTitle), text("”")], { type: "title" });
