import { Cause, Effect } from "effect";
import { discordSnapshotFailureCode } from "#chatImport/discord/snapshot/failure";
import { runDiscordSnapshot } from "#chatImport/discord/snapshot/snapshot";
import { failImport } from "#chatImport/runState";
import { ChatImportDiscordSnapshotDefinition } from "#jobDefinitions/chatImportDiscordSnapshot";
import { implementJob } from "#lib/jobs/index";

export const ChatImportDiscordSnapshot = implementJob(ChatImportDiscordSnapshotDefinition, {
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
