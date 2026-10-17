import type { JSONContent } from "@tiptap/core";
import { contentToEnrichedHtml, enrichedHtmlToContent } from "@reintersect/tiptap/enriched";
import { isEmptyContent } from "@reintersect/tiptap/isomorphic";
import { Either, Option } from "effect";
import { editorDraftSignature } from "./draftReconcile";

export const EMPTY_DRAFT_CONTENT: JSONContent = { type: "doc", content: [] };

export const draftHtml = (content: JSONContent) =>
  Option.map(Either.getRight(contentToEnrichedHtml(content)), (html) => `<html>${html}</html>`);

export const draftContentFromHtml = (html: string) => Either.getRight(enrichedHtmlToContent(html));

export const editorShapedContent = (content: JSONContent) =>
  Option.flatMap(draftHtml(content), draftContentFromHtml);

const contentSignature = (content: JSONContent) =>
  editorDraftSignature({ content, targetReplyId: null, internal: undefined });

export const sameDraftContent = (left: JSONContent, right: JSONContent) =>
  isEmptyContent(left) ? isEmptyContent(right) : contentSignature(left) === contentSignature(right);
