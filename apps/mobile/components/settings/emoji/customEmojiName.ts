import type { CustomEmoji } from "@/components/settings/emoji/types";
import { m } from "@reintersect/copy/messages";
import { CUSTOM_EMOJI_NAME_PATTERN } from "@reintersect/effect/schema";
import { isStandardEmojiShortcode } from "@reintersect/tiptap/isomorphic/emoji";

export const normalizedEmojiName = (value: string) => value.trim().toLowerCase();

export interface CustomEmojiNameIssueOptions {
  value: string;
  currentId?: string;
  emoji: ReadonlyArray<CustomEmoji>;
}

export const customEmojiNameIssue = ({ value, currentId, emoji }: CustomEmojiNameIssueOptions) => {
  const normalized = normalizedEmojiName(value);
  if (!CUSTOM_EMOJI_NAME_PATTERN.test(normalized))
    return m.settings_workspace_emoji_name_issue_format();
  if (isStandardEmojiShortcode(normalized)) return m.settings_workspace_emoji_name_issue_reserved();
  const taken = emoji.some(
    (row) =>
      row.id !== currentId &&
      (row.name === normalized || row.aliases.some((alias) => alias.name === normalized)),
  );
  if (taken) return m.settings_workspace_emoji_name_issue_taken();
  return null;
};
