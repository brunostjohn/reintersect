import type { DiscordMessage } from "./types.ts";
import { HashSet } from "effect";

export const DISCORD_MESSAGE_TYPES = {
  default: 0,
  reply: 19,
  chatInputCommand: 20,
  threadStarter: 21,
  contextMenuCommand: 23,
} as const;

const CONTENT_TYPES = HashSet.fromIterable<number>([
  DISCORD_MESSAGE_TYPES.default,
  DISCORD_MESSAGE_TYPES.reply,
  DISCORD_MESSAGE_TYPES.threadStarter,
]);

const COMMAND_TYPES = HashSet.fromIterable<number>([
  DISCORD_MESSAGE_TYPES.chatInputCommand,
  DISCORD_MESSAGE_TYPES.contextMenuCommand,
]);

export const classifyDiscordMessage = (message: DiscordMessage) => {
  if (HashSet.has(COMMAND_TYPES, message.type)) return "bot";
  if (!HashSet.has(CONTENT_TYPES, message.type)) return "noise";

  return message.author.isBot || message.isWebhook ? "bot" : "keep";
};
