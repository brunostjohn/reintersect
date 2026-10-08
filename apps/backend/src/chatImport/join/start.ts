import { Effect } from "effect";
import { DiscordJoinLinkOffError } from "#chatImport/discord/errors";
import { isDiscordJoinOpen, loadDiscordJoin } from "./lookup";

export const startDiscordJoin = Effect.fn("chatImport.join.start")(function* (token: string) {
  const join = yield* loadDiscordJoin(token);

  if (!isDiscordJoinOpen(join)) return yield* new DiscordJoinLinkOffError();
});
