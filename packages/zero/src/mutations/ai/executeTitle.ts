import type { JSONContent } from "@tiptap/core";
import { conversationTitleText } from "@reintersect/effect/clientUtils";
import { externalReferenceText } from "@reintersect/tiptap/isomorphic";
import { projectDocumentSegments } from "@reintersect/tiptap/isomorphic/projection";
import { Array, Match, Option, pipe } from "effect";

export const EXECUTE_TITLE_PREFIX = "Execute: ";
export const EXECUTE_TITLE_MAX_LENGTH = 200;
const UNTITLED = "Untitled";

const segmentText = (segment: ReturnType<typeof projectDocumentSegments>[number]) =>
  Match.value(segment).pipe(
    Match.when({ type: "text" }, ({ text }) => text),
    Match.when({ type: "mention" }, ({ attrs }) => attrs.text ?? ""),
    Match.when({ type: "externalReference" }, ({ attrs }) => externalReferenceText(attrs)),
    Match.exhaustive,
  );

const writtenTitleText = (title: JSONContent) =>
  pipe(projectDocumentSegments(title), Array.map(segmentText), Array.join(""), (text) =>
    text.replaceAll(/\s+/g, " "),
  );

const postTitleText = (title: JSONContent, aiGeneratedTitle: string | null | undefined) =>
  Option.getOrElse(
    conversationTitleText({ written: writtenTitleText(title), machine: aiGeneratedTitle }),
    () => UNTITLED,
  );

export const executeConversationTitle = (title: JSONContent, aiGeneratedTitle?: string | null) =>
  `${EXECUTE_TITLE_PREFIX}${postTitleText(title, aiGeneratedTitle)}`.slice(
    0,
    EXECUTE_TITLE_MAX_LENGTH,
  );

export const chatConversationTitle = (title: JSONContent, aiGeneratedTitle?: string | null) =>
  postTitleText(title, aiGeneratedTitle).slice(0, EXECUTE_TITLE_MAX_LENGTH);
