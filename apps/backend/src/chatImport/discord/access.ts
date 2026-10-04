import { ChatImportStateError } from "@reintersect/effect/errors";
import { Effect } from "effect";
import { loadImportForAdmin, requireImportAccess } from "#chatImport/access";

export const requireDiscordImportAccess = requireImportAccess("discord");

export const loadDiscordImportForAdmin = Effect.fn("chatImport.discord.loadImportForAdmin")(
  function* (importId: string) {
    const loaded = yield* loadImportForAdmin(importId);

    if (loaded.chatImport.provider !== "discord") {
      return yield* new ChatImportStateError({ expected: "discord" });
    }

    return loaded;
  },
);
