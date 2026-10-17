import type { JSONContent } from "@tiptap/core";
import { m } from "@reintersect/copy/messages";
import { conversationTitleText } from "@reintersect/effect/clientUtils";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { Array, Option, pipe } from "effect";

export const MACHINE_TITLE_TONE = "text-foreground/75";

export interface ConversationTitleSource {
  readonly title?: unknown;
  readonly aiGeneratedTitle?: string | null;
}

export interface ConversationTitle {
  readonly text: string;
  readonly origin: "person" | "machine" | "untitled";
}

export const conversationTitle = ({ title, aiGeneratedTitle }: ConversationTitleSource) =>
  pipe(
    conversationTitleText({
      written: plainTextFromContent(title as JSONContent | null | undefined),
      machine: undefined,
    }),
    Option.map((text): ConversationTitle => ({ text, origin: "person" })),
    Option.orElse(() =>
      Option.map(
        conversationTitleText({ written: undefined, machine: aiGeneratedTitle }),
        (text): ConversationTitle => ({ text, origin: "machine" }),
      ),
    ),
    Option.getOrElse(
      (): ConversationTitle => ({ text: m.common_labels_untitled_post(), origin: "untitled" }),
    ),
  );

const isBlankInline = (node: JSONContent) =>
  node.type === "hardBreak" || (node.type === "text" && (node.text ?? "").trim() === "");

const isBlankParagraph = (block: JSONContent) =>
  block.type === "paragraph" && Array.every(block.content ?? [], isBlankInline);

export const isBlankDocument = (content: unknown) =>
  Array.every((content as JSONContent | null | undefined)?.content ?? [], isBlankParagraph);
