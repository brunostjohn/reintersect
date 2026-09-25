import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import { m } from "@reintersect/copy/messages";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic";
import { contentToPlainText } from "@reintersect/tiptap-svelte";
import { Schema } from "effect";

export type SavedDraftRow = NonNullable<QueryResultType<typeof queries.postDrafts.mine>>[number];
export type SavedDraftCircles = NonNullable<QueryResultType<typeof queries.circles.myCircles>>;

const collapseWhitespace = (text: string) => text.replace(/\s+/g, " ").trim();

export const draftDisplayTitle = (draft: SavedDraftRow): string => {
  const plainTitle = collapseWhitespace(
    contentToPlainText(Schema.decodeUnknownSync(JsonContentSchema)(draft.title), "title"),
  );

  return plainTitle.length > 0 ? plainTitle : m.composer_drafts_untitled();
};

export const draftPlainBody = (draft: SavedDraftRow): string =>
  collapseWhitespace(
    contentToPlainText(Schema.decodeUnknownSync(JsonContentSchema)(draft.content), "posts"),
  );

export const draftCircle = (draft: SavedDraftRow, circles: SavedDraftCircles) =>
  circles.find(({ team }) => team?.id === draft.teamId)?.team;
