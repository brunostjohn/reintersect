import type { TeamVisibility } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";

export const promotedFromPrivateSource = Effect.fn("memory.promotedFromPrivateSource")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  const [promoted, folded] = yield* Effect.all(
    [
      db.chatArchiveMessage.findUnique({
        where: { postId },
        select: { importId: true, sourceChannelId: true },
      }),
      db.chatImportChannel.findUnique({
        where: { foldedPostId: postId },
        select: { importId: true, sourceChannelId: true },
      }),
    ],
    { concurrency: 2 },
  );
  const origin = Option.orElse(Option.fromNullable(promoted), () => Option.fromNullable(folded));

  return yield* Option.match(origin, {
    onNone: () => Effect.succeed(false),
    onSome: (channelKey) =>
      db.chatImportChannel
        .findUnique({
          where: { importId_sourceChannelId: channelKey },
          select: { isPrivate: true },
        })
        .pipe(
          Effect.map((channel) =>
            Option.match(Option.fromNullable(channel), {
              onNone: () => true,
              onSome: ({ isPrivate }) => isPrivate,
            }),
          ),
        ),
  });
});

export interface PrivatePostSourceOptions {
  readonly id: string;
  readonly team: { readonly visibility: TeamVisibility };
}

export const privatePostSource = Effect.fn("memory.privatePostSource")(function* ({
  id,
  team,
}: PrivatePostSourceOptions) {
  if (team.visibility === "private") return true;

  return yield* promotedFromPrivateSource(id);
});
