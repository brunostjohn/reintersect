import type { ActorIdentityRow } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import type { NotificationActor } from "#lib/notifications/types";
import { PrismaService } from "@reintersect/database";
import { resolveActorAvatarUrl } from "@reintersect/effect/services";
import { actorIdentity, profileName } from "@reintersect/effect/utils";
import { Effect, Option, pipe } from "effect";
import { inline, notificationText, text } from "#lib/notifications/notificationText";
import { actorNotificationAvatar } from "#notifications/avatarKey";

interface LoadMentionPeopleOptions {
  readonly author: ActorIdentityRow;
  readonly mentionedMemberId: string;
}

export const loadMentionPeople = Effect.fn("PersonMentioned.loadPeople")(function* ({
  author,
  mentionedMemberId,
}: LoadMentionPeopleOptions) {
  const db = yield* PrismaService;

  const identity = actorIdentity(author);
  const { avatar, recipient } = yield* Effect.all(
    {
      avatar: actorNotificationAvatar({
        avatar: identity.avatar,
        imageTransformedAt: author.member?.user.imageTransformedAt ?? null,
      }).pipe(Effect.flatMap((source) => resolveActorAvatarUrl({ avatar: source, cdn: "apollo" }))),
      recipient: db.member.findUniqueOrThrow({
        where: { id: mentionedMemberId },
        include: { user: true },
      }),
    },
    { concurrency: "unbounded" },
  );

  return {
    author: {
      avatar: Option.getOrUndefined(avatar),
      firstName: identity.firstName,
      kind: identity.kind,
      fullName: pipe(
        Option.fromNullable(author.member),
        Option.map(({ user }) => profileName(user, "the author")),
        Option.getOrElse(() => identity.name),
      ),
      userId: identity.userId,
    },
    recipient,
  };
});

export const pushActorOf = (author: ActorIdentityRow) =>
  pipe(
    Option.fromNullable(author.member),
    Option.map(
      ({ id, user }): NotificationActor => ({
        id,
        firstName: user.firstName,
        lastName: user.lastName,
      }),
    ),
    Option.getOrUndefined,
  );

export const personMentionSubject = (lead: string, postTitle: JSONContent) =>
  notificationText([text(`${lead} “`), inline(postTitle), text("”")], { type: "title" });
