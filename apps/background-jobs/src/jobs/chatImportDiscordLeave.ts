import { Effect, Schema } from "effect";
import { leaveDiscordGuild } from "#chatImport/discord/lifecycle/leave";
import { createJob } from "#lib/jobs/index";

export const ChatImportDiscordLeave = createJob({
  id: "chat-import-discord-leave",
  payload: Schema.Struct({ importId: Schema.String }),
  concurrency: 2,
  run: Effect.fn("ChatImportDiscordLeaveJob.run")(function* ({ importId }) {
    yield* leaveDiscordGuild({ importId });
  }),
  onFinalFailure: ({ importId }: { importId: string }) =>
    Effect.logWarning("Leaving the Discord server failed; the sweep retries it", { importId }),
});
