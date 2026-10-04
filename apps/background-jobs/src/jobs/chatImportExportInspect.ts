import { PrismaService } from "@reintersect/database";
import { Cause, Effect, Match, Option, Schema } from "effect";
import { runDiscordExportInspect } from "#chatImport/discord/archive/inspect";
import { failExportPart } from "#chatImport/messagesTrack";
import { failureCodeFor } from "#chatImport/runState";
import { runExportInspect } from "#chatImport/slack/inspect";
import { createJob } from "#lib/jobs/index";

export const ChatImportExportInspect = createJob({
  id: "chat-import-export-inspect",
  payload: Schema.Struct({ partId: Schema.String }),
  concurrency: 1,
  run: Effect.fn("ChatImportExportInspectJob.run")(function* ({ partId }) {
    const db = yield* PrismaService;

    const part = yield* db.chatImportExportPart.findUnique({
      where: { id: partId },
      select: { import: { select: { provider: true } } },
    });

    yield* Option.match(Option.fromNullable(part), {
      onNone: () => Effect.void,
      onSome: ({ import: { provider } }) =>
        Match.value(provider).pipe(
          Match.when("slack", () => runExportInspect(partId)),
          Match.when("discord", () => runDiscordExportInspect(partId)),
          Match.exhaustive,
        ),
    });
  }),
  onFinalFailure: ({ partId }: { partId: string }, cause) =>
    failExportPart({ partId, code: failureCodeFor(Cause.squash(cause)) }),
});
