import { Effect } from "effect";
import { leaveDiscordGuild } from "#chatImport/discord/lifecycle/leave";
import { ChatImportDiscordLeaveDefinition } from "#jobDefinitions/chatImportDiscordLeave";
import { implementJob } from "#lib/jobs/index";

export const ChatImportDiscordLeave = implementJob(ChatImportDiscordLeaveDefinition, {
  run: Effect.fn("ChatImportDiscordLeaveJob.run")(function* ({ importId }) {
    yield* leaveDiscordGuild({ importId });
  }),
  onFinalFailure: ({ importId }: { importId: string }) =>
    Effect.logWarning("Leaving the Discord server failed; the sweep retries it", { importId }),
});
