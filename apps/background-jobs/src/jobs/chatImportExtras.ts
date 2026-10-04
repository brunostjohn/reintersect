import { PrismaService } from "@reintersect/database";
import { Effect, Match, Option, Schema } from "effect";
import { runDiscordExtras } from "#chatImport/discord/extras/extras";
import { transitionTrack } from "#chatImport/runState";
import { runChatImportExtras } from "#chatImport/slack/extras";
import { createJob } from "#lib/jobs/index";

export const ChatImportExtras = createJob({
  id: "chat-import-extras",
  payload: Schema.Struct({ importId: Schema.String }),
  concurrency: 2,
  run: Effect.fn("ChatImportExtrasJob.run")(function* ({ importId }) {
    const db = yield* PrismaService;

    const imported = yield* db.chatImport.findUnique({
      where: { id: importId },
      select: { provider: true },
    });

    yield* Option.match(Option.fromNullable(imported), {
      onNone: () => Effect.void,
      onSome: ({ provider }) =>
        Match.value(provider).pipe(
          Match.when("slack", () => runChatImportExtras(importId)),
          Match.when("discord", () => runDiscordExtras(importId)),
          Match.exhaustive,
        ),
    });
  }),
  onFinalFailure: ({ importId }: { importId: string }) =>
    transitionTrack({ importId, track: "extras", from: ["queued", "running"], to: "failed" }),
});
