import type { JSONContent } from "@tiptap/core";
import type { Option } from "effect";
import {
  documentNode,
  paragraphNode,
  QUOTE_NODE_TYPE,
  textDocument,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { renderAgentDocument } from "@reintersect/tiptap/server";
import { Array, Effect, Match, pipe, String } from "effect";
import { scrubDashes } from "#voice/scrub";

const PROMPT_ATOM_TYPES: ReadonlyArray<string> = [
  "hardBreak",
  "mention",
  "emoji",
  "customEmoji",
  "externalReference",
];

const MARKDOWN_CODE = /(```[\s\S]*?```|`[^`\n]*`)/;

const promptInline = (node: JSONContent): ReadonlyArray<JSONContent> =>
  Match.value(node.type ?? "").pipe(
    Match.when("text", () =>
      String.isNonEmpty(node.text ?? "") ? [textNode(node.text ?? "")] : [],
    ),
    Match.when(
      (type) => Array.contains(PROMPT_ATOM_TYPES, type),
      (type) => [{ type, attrs: node.attrs }],
    ),
    Match.orElse(() => []),
  );

const promptParagraph = (content: ReadonlyArray<JSONContent>) =>
  Array.match(Array.flatMap(content, promptInline), {
    onEmpty: () => [],
    onNonEmpty: (inline) => [paragraphNode(inline)],
  });

const textLines = (text: string) =>
  pipe(String.split(text, "\n"), Array.map(String.trim), Array.filter(String.isNonEmpty));

const renderedParagraphs = (node: JSONContent) =>
  Array.map(textLines(renderAgentDocument(documentNode([node]))), (line) =>
    paragraphNode([textNode(line)]),
  );

const promptBlocks = (node: JSONContent): ReadonlyArray<JSONContent> =>
  Match.value(node.type ?? "").pipe(
    Match.whenOr("paragraph", "heading", () => promptParagraph(node.content ?? [])),
    Match.when("codeBlock", () =>
      Array.flatMap(node.content ?? [], (child) =>
        Array.map(textLines(child.text ?? ""), (line) => paragraphNode([textNode(line)])),
      ),
    ),
    Match.whenOr(QUOTE_NODE_TYPE, "blockquote", "table", "poll", () => renderedParagraphs(node)),
    Match.whenOr("bulletList", "orderedList", "listItem", (type) =>
      Array.match(Array.flatMap(node.content ?? [], promptBlocks), {
        onEmpty: () => [],
        onNonEmpty: (content) => [{ type, attrs: node.attrs, content: [...content] }],
      }),
    ),
    Match.orElse(() => []),
  );

export interface RequestPromptDocumentOptions {
  readonly content: Option.Option<JSONContent>;
  readonly text: string;
}

export const requestPromptDocument = ({ content, text }: RequestPromptDocumentOptions) => {
  const fallback = textDocument(textLines(text));
  const projected = Array.flatMap(Array.fromOption(content), (document) =>
    Array.flatMap(document.content ?? [], promptBlocks),
  );

  return validateTiptapDocument({
    type: "agentPrompt",
    document: Array.isNonEmptyReadonlyArray(projected) ? documentNode(projected) : fallback,
  }).pipe(
    Effect.catchTag("ParseError", () =>
      validateTiptapDocument({ type: "agentPrompt", document: fallback }),
    ),
    Effect.orDie,
  );
};

export const scrubMarkdownDashes = (markdown: string) =>
  Array.join(
    Array.map(markdown.split(MARKDOWN_CODE), (segment, index) =>
      index % 2 === 1 ? segment : scrubDashes(segment),
    ),
    "",
  );
