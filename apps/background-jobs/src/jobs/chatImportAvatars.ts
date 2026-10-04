import { PrismaService } from "@reintersect/database";
import { Effect, Match, Option, Schema } from "effect";
import { importDiscordAvatars } from "#chatImport/discord/extras/avatars";
import { importSlackAvatars } from "#chatImport/slack/avatars";
import { createJob } from "#lib/jobs/index";

export const ChatImportAvatars = createJob({
  id: "chat-import-avatars",
  payload: Schema.Struct({ importId: Schema.String }),
  concurrency: 2,
  run: Effect.fn("ChatImportAvatarsJob.run")(function* ({ importId }) {
    const db = yield* PrismaService;

    const imported = yield* db.chatImport.findUnique({
      where: { id: importId },
      select: { provider: true },
    });

    yield* Option.match(Option.fromNullable(imported), {
      onNone: () => Effect.void,
      onSome: ({ provider }) =>
        Match.value(provider).pipe(
          Match.when("slack", () => importSlackAvatars(importId)),
          Match.when("discord", () => importDiscordAvatars(importId)),
          Match.exhaustive,
        ),
    });
  }),
  onFinalFailure: ({ importId }: { importId: string }) =>
    Effect.logWarning("Imported profile picture download exhausted its attempts", { importId }),
});
