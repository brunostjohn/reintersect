import { PrismaService } from "@reintersect/database";
import { Cause, Effect, Match, Option } from "effect";
import { runDiscordExportInspect } from "#chatImport/discord/archive/inspect";
import { failExportPart } from "#chatImport/messagesTrack";
import { failureCodeFor } from "#chatImport/runState";
import { runExportInspect } from "#chatImport/slack/inspect";
import { ChatImportExportInspectDefinition } from "#jobDefinitions/chatImportExportInspect";
import { implementJob } from "#lib/jobs/index";

export const ChatImportExportInspect = implementJob(ChatImportExportInspectDefinition, {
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
