import type { BookmarkRow } from "$lib/components/teams/bookmarks/types";
import { Array } from "effect";

export const bookmarkLinkCount = (rows: ReadonlyArray<Pick<BookmarkRow, "kind">>) =>
  Array.filter(rows, ({ kind }) => kind === "link").length;
