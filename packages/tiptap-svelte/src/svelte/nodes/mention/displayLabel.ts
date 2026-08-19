import type { JSONContent } from "@tiptap/core";
import removeMarkdown from "remove-markdown";
import { contentToPlainText } from "#svelte/contentToPlainText.ts";

export const getMentionDisplayLabel = (
  currentLabel: string | null | undefined,
  fallbackLabel: string,
) => currentLabel ?? fallbackLabel;

export const getPostMentionDisplayLabel = (title: unknown, fallbackLabel: string) =>
  title ? removeMarkdown(contentToPlainText(title as JSONContent, "title")) : fallbackLabel;
