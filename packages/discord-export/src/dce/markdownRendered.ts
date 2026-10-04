import type { DceMessage } from "./schema.ts";
import type { DceExportFile } from "./types.ts";
import { Array, Effect } from "effect";
import { DceMarkdownRenderedError } from "#errors";

const lostCustomEmoji = (message: DceMessage, content: string) =>
  Array.some(
    message.inlineEmojis ?? [],
    (emoji) => Boolean(emoji.id) && !content.includes(`:${emoji.name ?? ""}:${emoji.id ?? ""}>`),
  );

const lostUserMention = (message: DceMessage, content: string) =>
  (message.type ?? "Default") === "Default" &&
  !message.reference &&
  !message.interaction &&
  !message.author.isBot &&
  (message.mentions ?? []).length > 0 &&
  !content.includes("<@");

const isRendered = (message: DceMessage) => {
  const content = message.content ?? "";

  return lostCustomEmoji(message, content) || lostUserMention(message, content);
};

export const ensureRawMarkdown = (file: DceExportFile) =>
  Effect.when(
    Effect.fail(
      new DceMarkdownRenderedError({
        entryName: file.entryName,
        message: "Exported with --markdown true, so mentions and emoji are already replaced",
      }),
    ),
    () => Array.some(file.messages, isRendered),
  );
