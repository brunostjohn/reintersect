import { Cause, Effect, Schema } from "effect";
import { discordSnapshotFailureCode } from "#chatImport/discord/snapshot/failure";
import { runDiscordSnapshot } from "#chatImport/discord/snapshot/snapshot";
import { failImport } from "#chatImport/runState";
import { createJob } from "#lib/jobs/index";

export const ChatImportDiscordSnapshot = createJob({
  id: "chat-import-discord-snapshot",
  payload: Schema.Struct({ importId: Schema.String }),
  concurrency: 4,
  run: Effect.fn("ChatImportDiscordSnapshotJob.run")(function* ({ importId }) {
    yield* runDiscordSnapshot(importId);
  }),
  onFinalFailure: ({ importId }: { importId: string }, cause) =>
    failImport({
      importId,
      stage: "snapshot",
      code: discordSnapshotFailureCode(Cause.squash(cause)),
      track: "snapshot",
    }),
});
