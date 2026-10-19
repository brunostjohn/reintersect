import { Effect, Option } from "effect";
import { importDiscordEmoji } from "#chatImport/discord/extras/emoji";
import { loadActiveImport, transitionTrack } from "#chatImport/runState";
import { ChatImportScheduling } from "#chatImport/scheduling";

export const runDiscordExtras = Effect.fn("chatImport.discord.runExtras")(function* (
  importId: string,
) {
  const scheduling = yield* ChatImportScheduling;

  const active = yield* loadActiveImport(importId);

  if (Option.isNone(active)) return;

  const imported = active.value;
  const started = yield* transitionTrack({
    importId,
    track: "extras",
    from: ["idle", "queued", "running"],
    to: "running",
  });

  if (!started && imported.extrasStatus !== "completed") return;

  if (started) {
    yield* importDiscordEmoji(imported).pipe(Effect.when(() => imported.includeEmoji));
    yield* transitionTrack({ importId, track: "extras", from: ["running"], to: "completed" });
  }

  yield* scheduling.finalize({ importId, reason: "completed", restartKey: "extras" });
});
