import { Effect, Option } from "effect";
import { discordJoinAdminName, isDiscordJoinOpen, loadDiscordJoin, storedImageUrl } from "./lookup";

export const getDiscordJoin = Effect.fn("chatImport.join.info")(function* (token: string) {
  const join = yield* loadDiscordJoin(token);

  const logoUrl = yield* storedImageUrl(join.organization.logo);
  const adminImageUrl = yield* storedImageUrl(join.createdByMember?.user.image);

  return {
    active: isDiscordJoinOpen(join),
    workspace: { name: join.organization.name, logoUrl },
    server: {
      name: join.sourceWorkspaceName ?? "",
      iconUrl: Option.fromNullable(join.sourceWorkspaceIconUrl),
    },
    admin: { name: discordJoinAdminName(join), imageUrl: adminImageUrl },
  };
});
