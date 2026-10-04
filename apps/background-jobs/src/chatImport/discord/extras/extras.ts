import { Effect, Option } from "effect";
import { importDiscordEmoji } from "#chatImport/discord/extras/emoji";
import { loadActiveImport, transitionTrack } from "#chatImport/runState";

export const runDiscordExtras = Effect.fn("chatImport.discord.runExtras")(function* (
  importId: string,
) {
  const active = yield* loadActiveImport(importId);

  if (Option.isNone(active)) return;

  const imported = active.value;
  const started = yield* transitionTrack({
    importId,
    track: "extras",
    from: ["idle", "queued", "running"],
    to: "running",
  });

  if (!started) return;

  yield* importDiscordEmoji(imported).pipe(Effect.when(() => imported.includeEmoji));
  yield* transitionTrack({ importId, track: "extras", from: ["running"], to: "completed" });
});
