import { S3Service } from "@reintersect/effect/services";
import { Array, Effect, Order, pipe, Record } from "effect";
import { notificationAvatarKey } from "#notifications/avatarKey";

interface ReplyNotificationAuthorSource {
  firstName: string;
  id: string;
  image: string | null;
  imageTransformedAt: Date | null;
}

export const resolveReplyNotificationAuthors = Effect.fn("replyNotificationAuthors.resolve")(
  function* (authors: readonly ReplyNotificationAuthorSource[]) {
    const { getFileIfKey } = yield* S3Service;

    return yield* pipe(
      authors,
      Array.groupBy((author) => author.id),
      Record.values,
      Array.sortWith(Array.length, Order.reverse(Order.number)),
      Array.map(Array.headNonEmpty),
      Array.map(
        Effect.fn(function* (author) {
          return {
            firstName: author.firstName,
            avatar: yield* getFileIfKey({ key: yield* notificationAvatarKey(author) }),
            id: author.id,
          };
        }),
      ),
      Effect.all,
    );
  },
);
