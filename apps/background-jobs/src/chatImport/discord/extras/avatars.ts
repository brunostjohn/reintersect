import { Effect, Either } from "effect";
import { CHAT_IMPORT_IMAGE_MAX_BYTES } from "#chatImport/constants";
import { loadDiscordImage } from "#chatImport/discord/extras/image";
import { openArchiveMediaPart } from "#chatImport/discord/files/archiveMedia";
import { rehostAvatars } from "#chatImport/images/avatars";
import { applyWorkspaceLogo } from "#chatImport/images/workspaceLogo";

export const importDiscordAvatars = Effect.fn("chatImport.discord.importAvatars")(function* (
  importId: string,
) {
  const openArchive = yield* Effect.cachedFunction(openArchiveMediaPart);

  const loadImage = (url: string) =>
    loadDiscordImage({ url, maxBytes: CHAT_IMPORT_IMAGE_MAX_BYTES, openArchive });

  yield* applyWorkspaceLogo({ importId, download: loadImage });

  return yield* rehostAvatars({
    importId,
    download: ({ avatarUrl }) =>
      loadImage(avatarUrl).pipe(
        Effect.map(Either.right),
        Effect.catchTag("DiscordImageUnavailableError", ({ reason }) =>
          Effect.succeed(Either.left(reason)),
        ),
      ),
  });
}, Effect.scoped);
