import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";

export type BookmarkRow = QueryResultType<typeof queries.teamBookmarks.forCircle>[number];
export type BookmarkCustomEmoji = QueryResultType<typeof queries.customEmoji.workspace>[number];
