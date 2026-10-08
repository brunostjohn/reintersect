import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";

export type CustomEmoji = QueryResultType<typeof queries.customEmoji.workspace>[number];

export type CustomEmojiEditMode = "rename" | "meaning" | "alias";

export interface CustomEmojiEditing {
  id: string;
  mode: CustomEmojiEditMode;
}

export type CustomEmojiNameIssue = (value: string, currentId?: string) => string | null;
