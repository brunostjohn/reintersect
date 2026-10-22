import { makeChatTitleJob } from "#connect/chat/jobs";
import { ConnectDiscordTitleDefinition } from "#jobDefinitions/connectDiscordTitle";

export const ConnectDiscordTitle = makeChatTitleJob({
  definition: ConnectDiscordTitleDefinition,
  provider: "discord",
});
