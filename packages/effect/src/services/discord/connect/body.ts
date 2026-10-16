import type { RESTAPIAttachment } from "discord-api-types/v10";
import type { DiscordMessageContent, DiscordReactionEmoji, DiscordUploadFile } from "./types";
import { Array } from "effect";

const MAX_ALLOWED_MENTIONS = 100;

export const messageBody = ({
  content,
  embeds,
  components,
  allowedMentions,
  flags,
}: DiscordMessageContent) => ({
  content,
  embeds,
  components,
  allowed_mentions: {
    parse: [],
    users: Array.take(allowedMentions.users, MAX_ALLOWED_MENTIONS),
    roles: [],
  },
  flags,
});

export const withComponents = ({ components = [] }: Pick<DiscordMessageContent, "components">) =>
  Array.isNonEmptyReadonlyArray(components) ? true : undefined;

export const webhookAttachments = (
  attachments: ReadonlyArray<RESTAPIAttachment> | undefined,
  files: ReadonlyArray<DiscordUploadFile> | undefined,
) => {
  if (attachments === undefined && (files === undefined || files.length === 0)) return undefined;

  return [...(attachments ?? []), ...(files ?? []).map(({ name }, id) => ({ id, filename: name }))];
};

export const emojiSegment = ({ name, id }: DiscordReactionEmoji) =>
  id === undefined ? name : `${name}:${id}`;
