import { enrichedHtmlToContent, MENTION_TAG } from "@reintersect/tiptap/enriched";
import { mentionsReintersect } from "@reintersect/tiptap/isomorphic";
import { Either } from "effect";

export const htmlMentionsAgent = (html: string) =>
  html.includes(`<${MENTION_TAG}`) &&
  Either.match(enrichedHtmlToContent(html), {
    onLeft: () => false,
    onRight: mentionsReintersect,
  });
