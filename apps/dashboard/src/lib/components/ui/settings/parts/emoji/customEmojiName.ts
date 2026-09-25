import type { CustomEmojiNameIssue } from "./types";
import { m } from "@reintersect/copy/messages";
import {
  CUSTOM_EMOJI_NAME_MAX_LENGTH,
  CUSTOM_EMOJI_NAME_PATTERN,
} from "@reintersect/effect/schema";
import { Option } from "effect";

interface ValidateCustomEmojiNameOptions {
  readonly name: string;
  readonly takenNames: ReadonlySet<string>;
  readonly isReserved: (name: string) => boolean;
}

export const CUSTOM_EMOJI_NAME_ISSUE_COPY: Record<CustomEmojiNameIssue, string> = {
  format: m.settings_workspace_emoji_name_issue_format(),
  reserved: m.settings_workspace_emoji_name_issue_reserved(),
  taken: m.settings_workspace_emoji_name_issue_taken(),
};

const EDGE_SEPARATORS = /^[-_]+|[-_]+$/g;

export const normalizeCustomEmojiName = (name: string) => name.trim().toLowerCase();

export const slugifyEmojiName = (fileName: string) => {
  const extensionStart = fileName.lastIndexOf(".");
  const baseName = extensionStart > 0 ? fileName.slice(0, extensionStart) : fileName;

  return baseName
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(EDGE_SEPARATORS, "")
    .slice(0, CUSTOM_EMOJI_NAME_MAX_LENGTH)
    .replace(EDGE_SEPARATORS, "");
};

export const validateCustomEmojiName = ({
  name,
  takenNames,
  isReserved,
}: ValidateCustomEmojiNameOptions) => {
  const normalized = normalizeCustomEmojiName(name);

  if (!CUSTOM_EMOJI_NAME_PATTERN.test(normalized))
    return Option.some<CustomEmojiNameIssue>("format");
  if (isReserved(normalized)) return Option.some<CustomEmojiNameIssue>("reserved");
  if (takenNames.has(normalized)) return Option.some<CustomEmojiNameIssue>("taken");

  return Option.none<CustomEmojiNameIssue>();
};
