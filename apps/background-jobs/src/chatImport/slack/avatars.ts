import { Slack } from "@reintersect/effect/services";
import { Effect, Either } from "effect";
import { CHAT_IMPORT_IMAGE_MAX_BYTES } from "#chatImport/constants";
import { rehostAvatars } from "#chatImport/images/avatars";

export const importSlackAvatars = Effect.fn("chatImport.importSlackAvatars")(function* (
  importId: string,
) {
  const slack = yield* Slack;

  return yield* rehostAvatars({
    importId,
    download: ({ avatarUrl }) =>
      slack.downloadImage({ url: avatarUrl, maxBytes: CHAT_IMPORT_IMAGE_MAX_BYTES }).pipe(
        Effect.map(Either.right),
        Effect.catchTags({
          SlackApiError: ({ cause }) => Effect.succeed(Either.left(cause._tag)),
          SlackRateLimitedError: () => Effect.succeed(Either.left("rateLimited")),
        }),
      ),
  });
});
