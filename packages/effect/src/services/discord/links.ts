import type { DiscordMessageUrlOptions } from "./types";

const DISCORD_APP_URL = "https://discord.com";

export const discordMessageUrl = ({ guildId, channelId, messageId }: DiscordMessageUrlOptions) =>
  `${DISCORD_APP_URL}/channels/${guildId}/${channelId}/${messageId}`;
