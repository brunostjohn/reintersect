import type { ActorAvatar, ActorIdentityKind } from "@reintersect/effect/utils";
import { resolveActorAvatarUrl } from "@reintersect/effect/services";
import { Array, Effect, Option, Order, pipe, Record } from "effect";
import { actorNotificationAvatar } from "#notifications/avatarKey";

interface ReplyNotificationAuthorSource {
  readonly firstName: string;
  readonly id: string;
  readonly kind: ActorIdentityKind;
  readonly avatar: Option.Option<ActorAvatar>;
  readonly imageTransformedAt: Date | null;
}

export const resolveReplyNotificationAuthors = Effect.fn("replyNotificationAuthors.resolve")(
  function* (authors: readonly ReplyNotificationAuthorSource[]) {
    return yield* pipe(
      authors,
      Array.groupBy((author) => author.id),
      Record.values,
      Array.sortWith(Array.length, Order.reverse(Order.number)),
      Array.map(Array.headNonEmpty),
      Array.map(
        Effect.fn(function* (author) {
          const avatar = yield* resolveActorAvatarUrl({
            avatar: yield* actorNotificationAvatar(author),
            cdn: "apollo",
          });

          return {
            firstName: author.firstName,
            avatar: Option.getOrUndefined(avatar),
            id: author.id,
            kind: author.kind,
          };
        }),
      ),
      Effect.all,
    );
  },
);
