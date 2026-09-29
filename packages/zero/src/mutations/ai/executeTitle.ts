import type { JSONContent } from "@tiptap/core";
import { projectDocumentSegments } from "@reintersect/tiptap/isomorphic/projection";
import { Array, Option, pipe, String } from "effect";

export const EXECUTE_TITLE_PREFIX = "Execute: ";
export const EXECUTE_TITLE_MAX_LENGTH = 200;
const UNTITLED = "Untitled";

const segmentText = (segment: ReturnType<typeof projectDocumentSegments>[number]) =>
  segment.type === "text" ? segment.text : (segment.attrs.text ?? "");

const postTitleText = (title: JSONContent) =>
  pipe(
    projectDocumentSegments(title),
    Array.map(segmentText),
    Array.join(""),
    (text) => text.replaceAll(/\s+/g, " ").trim(),
    Option.liftPredicate(String.isNonEmpty),
    Option.getOrElse(() => UNTITLED),
  );

export const executeConversationTitle = (title: JSONContent) =>
  `${EXECUTE_TITLE_PREFIX}${postTitleText(title)}`.slice(0, EXECUTE_TITLE_MAX_LENGTH);

export const chatConversationTitle = (title: JSONContent) =>
  postTitleText(title).slice(0, EXECUTE_TITLE_MAX_LENGTH);
