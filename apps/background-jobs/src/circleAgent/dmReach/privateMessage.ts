import type { JSONContent } from "@tiptap/core";
import type { VisualReplyRoom, VisualTag } from "#circleAgent/visualReply/index";
import type { PrivateReplyMessageOptions } from "./types.ts";
import { isCuid } from "@paralleldrive/cuid2";
import {
  AGENT_BLOCK,
  decodeAgentBlockAttrs,
  documentNode,
  ExternalReferenceAttrsSchema,
  externalReferenceLabel,
  INTEGRATION_BLOCK,
  integrationBlockLines,
} from "@reintersect/tiptap/isomorphic";
import { renderAgentDocument } from "@reintersect/tiptap/server";
import { Array, Effect, Either, Match, Option, pipe, Schema, String } from "effect";
import { memberTimeZone } from "#circleAgent/localTime";
import { parseTagAttrs, scanVisualTags, tagAttr } from "#circleAgent/visualReply/tags";
import { scrubDashes } from "#voice/scrub";
import { blockTagMarkdown } from "./privateBlocks.ts";
import { privateCard } from "./privateCards.ts";
import { conversationMention, markdownLink, mdxAttributes } from "./privateMarkup.ts";
import { privateQuote } from "./privateQuotes.ts";

const PIECE_PATTERN = /\u{E004}(\d+)\u{E005}/gu;

const CODE = /(```[\s\S]*?```|`[^`\n]*`)/;

const ANY_TAG = /<\/?([A-Za-z][\w.-]*)(?:\s[^<>]*)?\/?>/g;

const MENTION_TAG = /<Mention\b([^<>]*?)\/?>(?:<\/Mention>)?/g;

const MEDIA_TAG = /<(Image|Video)\b([^<>]*?)\/?>(?:<\/(?:Image|Video)>)?/g;

const KEPT_TAGS: ReadonlyArray<string> = ["Mention", "Image", "Video"];

const LINE_BREAK_TAG = "br";

const CHIP_MENTION_TYPES: ReadonlyArray<string> = ["circle", "conversation"];

const EXTRA_BLANK_LINES = /\n{3,}/g;

const piece = (index: number) => `\u{E004}${index}\u{E005}`;

const visualAudience = ({ visuals, audience }: VisualReplyRoom) =>
  Option.map(
    Option.all({
      target: Option.fromNullable(visuals),
      scope: Option.fromNullable(audience),
    }),
    ({ target, scope }) => ({ reader: target.reader, scope }),
  );

const spliced = (markdown: string, tags: ReadonlyArray<VisualTag>) => {
  const marked = Array.reduce(tags, { cursor: 0, text: "" }, ({ cursor, text }, tag, index) => ({
    cursor: tag.index + tag.length,
    text: `${text}${markdown.slice(cursor, tag.index)}\n\n${piece(index)}\n\n`,
  }));

  return `${marked.text}${markdown.slice(marked.cursor)}`;
};

const withoutForeignTags = (text: string) =>
  text.replace(ANY_TAG, (tag, name: string) =>
    Match.value(name).pipe(
      Match.when(
        (shown) => Array.contains(KEPT_TAGS, shown),
        () => tag,
      ),
      Match.when(
        (shown) => String.toLowerCase(shown) === LINE_BREAK_TAG,
        () => "\n",
      ),
      Match.orElse(() => ""),
    ),
  );

const mentionMarkdown = (source: string, { roster, askerMemberId }: VisualReplyRoom) => {
  const attrs = parseTagAttrs(source);
  const id = tagAttr(attrs, "id");
  const member = Option.flatMap(id, (memberId) =>
    Array.findFirst(roster, (candidate) => candidate.memberId === memberId),
  );
  const chip = pipe(
    Option.all({ type: tagAttr(attrs, "type"), id }),
    Option.filter(({ type, id: itemId }) =>
      type === "person"
        ? Option.isSome(member) && itemId !== askerMemberId
        : Array.contains(CHIP_MENTION_TYPES, type),
    ),
    Option.map(
      ({ type, id: itemId }) =>
        `<Mention${mdxAttributes([
          ["type", Option.some(type)],
          ["id", Option.some(itemId)],
        ])} />`,
    ),
  );

  return Option.getOrElse(chip, () =>
    pipe(
      tagAttr(attrs, "label"),
      Option.orElse(() => Option.map(member, ({ name }) => name)),
      Option.orElse(() => Option.filter(id, (value) => !isCuid(value))),
      Option.getOrElse(() => ""),
    ),
  );
};

const mediaMarkdown = (name: string, source: string) => {
  const attrs = parseTagAttrs(source);
  const assetId = tagAttr(attrs, "assetId");
  const title = Option.orElse(tagAttr(attrs, "title"), () => tagAttr(attrs, "alt"));
  const alt = Option.orElse(tagAttr(attrs, "alt"), () => tagAttr(attrs, "title"));
  const src = Option.filter(tagAttr(attrs, "src"), (url) => url.startsWith("https://"));
  const tag = Match.value(name).pipe(
    Match.when("Video", () =>
      Option.map(assetId, (id) => `<Video${mdxAttributes([["assetId", Option.some(id)]])} />`),
    ),
    Match.orElse(() =>
      Option.match(assetId, {
        onSome: (id) =>
          Option.some(
            `<Image${mdxAttributes([
              ["assetId", Option.some(id)],
              ["title", title],
              ["alt", alt],
            ])} />`,
          ),
        onNone: () =>
          Option.map(
            src,
            (url) =>
              `<Image${mdxAttributes([
                ["src", Option.some(url)],
                ["alt", alt],
              ])} />`,
          ),
      }),
    ),
  );

  return Option.match(tag, { onNone: () => "", onSome: (shown) => `\n\n${shown}\n\n` });
};

const proseSegment = (segment: string, room: VisualReplyRoom) =>
  scrubDashes(withoutForeignTags(segment))
    .replace(MENTION_TAG, (_tag, source: string) => mentionMarkdown(source, room))
    .replace(MEDIA_TAG, (_tag, name: string, source: string) => mediaMarkdown(name, source))
    .replace(EXTRA_BLANK_LINES, "\n\n");

const proseMarkdown = (marked: string, room: VisualReplyRoom) =>
  Array.join(
    Array.map(String.split(marked, CODE), (segment, index) =>
      index % 2 === 0 ? proseSegment(segment, room) : segment,
    ),
    "",
  );

const referenceLine = (attrs: unknown) =>
  Option.match(Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)(attrs), {
    onNone: () => "",
    onSome: (reference) => markdownLink(externalReferenceLabel(reference), reference.url),
  });

const agentBlockLine = (attrs: unknown) =>
  Either.match(decodeAgentBlockAttrs(attrs), {
    onLeft: () => "",
    onRight: ({ kind, id }) => (kind === "decision" ? "" : conversationMention(id)),
  });

const footerMarkdown = (node: JSONContent) =>
  Match.value(node.type ?? "").pipe(
    Match.when("referenceBlock", () => referenceLine(node.attrs)),
    Match.when(INTEGRATION_BLOCK, () => Array.join(integrationBlockLines(node.attrs), "\n\n")),
    Match.when(AGENT_BLOCK, () => agentBlockLine(node.attrs)),
    Match.orElse(() => renderAgentDocument(documentNode([node]))),
  );

export const privateReplyMessage = Effect.fn("circleAgent.dmReach.privateReplyMessage")(function* ({
  markdown,
  footer,
  room,
  timeZone,
}: PrivateReplyMessageOptions) {
  const tags = scanVisualTags(markdown);
  const audience = visualAudience(room);
  const zone = memberTimeZone(timeZone);

  const pieces = yield* Effect.forEach(tags, (tag) =>
    Match.value(tag.name).pipe(
      Match.when("Card", () => privateCard({ tag, audience })),
      Match.when("Quote", () => privateQuote({ tag, audience, zone })),
      Match.orElse(() => Effect.succeed(blockTagMarkdown(tag, room))),
    ),
  );
  const body = proseMarkdown(spliced(markdown, tags), room).replace(
    PIECE_PATTERN,
    (_piece, index: string) => Option.getOrElse(Array.get(pieces, Number(index)), () => ""),
  );

  yield* Effect.annotateCurrentSpan({
    "circle_agent.private_visual_tags": tags.length,
    "circle_agent.private_footer_nodes": footer.length,
  });

  return pipe(
    [body, ...Array.map(footer, footerMarkdown)],
    Array.map(String.trim),
    Array.filter(String.isNonEmpty),
    Array.join("\n\n"),
  );
});
