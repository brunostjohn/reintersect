import type { JSONContent } from "@tiptap/core";
import type { MentionAttrs } from "#isomorphic/index.ts";
import type { DiscordRenderContext, InlineMark, Rendered } from "./types.ts";
import { formatVideoTimestamp, videoMomentSearch } from "@reintersect/effect/schema/videoMoments";
import { Array, Match, Option, Predicate, pipe, Record, Schema, String } from "effect";
import {
  mentionAttrsOption,
  standardEmojiCharacter,
  VideoMomentAttrsSchema,
} from "#isomorphic/index.ts";
import { humaniseNodeName } from "#server/slack/inline.ts";
import { referenceTargetOf } from "#server/slack/referenceTarget.ts";
import { discordUrl, isDiscordSnowflake, userMention } from "./markdown.ts";
import { referenceLineSegments } from "./references.ts";
import {
  BOLD,
  InlineSegment,
  ITALIC,
  linkedSegment,
  linkMark,
  STRIKE,
  sortMarks,
  textSegment,
  UNDERLINE,
} from "./segments.ts";

const STYLE_MARKS: ReadonlyArray<readonly [string, InlineMark]> = [
  ["strike", STRIKE],
  ["underline", UNDERLINE],
  ["bold", BOLD],
  ["italic", ITALIC],
];

const TEXTBLOCK_TYPES: ReadonlyArray<string> = ["paragraph", "heading", "codeBlock"];

export const rendered = <A>(
  items: ReadonlyArray<A>,
  unsupported: ReadonlyArray<string> = [],
): Rendered<A> => ({ items, unsupported });

export const combine = <A>(parts: ReadonlyArray<Rendered<A>>) =>
  rendered(
    Array.flatMap(parts, (part) => part.items),
    Array.flatMap(parts, (part) => part.unsupported),
  );

const collapsedInline = (name: string) =>
  rendered([textSegment(`[${humaniseNodeName(name)}]`)], [name]);

const markNames = (marks: JSONContent["marks"]) => Array.map(marks ?? [], (mark) => mark.type);

const styleMarks = (marks: JSONContent["marks"]) => {
  const names = markNames(marks);

  return Array.filterMap(STYLE_MARKS, ([name, mark]) =>
    Option.liftPredicate(mark, () => Array.contains(names, name)),
  );
};

const hrefOf = (marks: JSONContent["marks"]) =>
  pipe(
    Array.findFirst(marks ?? [], (mark) => mark.type === "link"),
    Option.flatMapNullable((mark) => mark.attrs?.href),
    Option.filter(Predicate.isString),
    Option.filter(String.isNonEmpty),
  );

const codeSegment = (text: string, marks: JSONContent["marks"]) =>
  InlineSegment.Code({
    text,
    marks: sortMarks([
      ...Option.toArray(Option.map(Option.flatMap(hrefOf(marks), discordUrl), linkMark)),
      ...styleMarks(marks),
    ]),
  });

const textNodeSegments = (node: JSONContent) => {
  const text = node.text ?? "";

  if (text.length === 0) return [];
  if (Array.contains(markNames(node.marks), "code")) return [codeSegment(text, node.marks)];

  return [
    Option.match(
      Option.filter(hrefOf(node.marks), () => String.isNonEmpty(text.trim())),
      {
        onNone: () => textSegment(text, styleMarks(node.marks)),
        onSome: (url) => linkedSegment({ label: text, url, marks: styleMarks(node.marks) }),
      },
    ),
  ];
};

interface PersonSegmentOptions {
  readonly label: string;
  readonly userId: Option.Option<string>;
}

export const personSegment = ({ label, userId }: PersonSegmentOptions) =>
  Option.match(Option.filter(userId, isDiscordSnowflake), {
    onNone: () => textSegment(label),
    onSome: (id) =>
      InlineSegment.Token({ markdown: userMention(id), marks: [], userId: Option.some(id) }),
  });

const discordUserOf = (context: DiscordRenderContext, mention: MentionAttrs) =>
  mention.itemType === "person" ? context.discordUserId(mention) : Option.none();

const mentionSegments = (node: JSONContent, context: DiscordRenderContext) =>
  Option.match(mentionAttrsOption(node.attrs), {
    onNone: () => collapsedInline("mention"),
    onSome: (mention) =>
      rendered([
        personSegment({
          label: context.mentionLabel(mention),
          userId: discordUserOf(context, mention),
        }),
      ]),
  });

const emojiSegments = (node: JSONContent) =>
  pipe(
    Option.fromNullable(node.attrs?.name),
    Option.filter(Predicate.isString),
    Option.filter(String.isNonEmpty),
    Option.match({
      onNone: () => collapsedInline("emoji"),
      onSome: (name) =>
        rendered([
          Option.match(standardEmojiCharacter(name), {
            onNone: () => textSegment(`:${name}:`),
            onSome: (character) =>
              InlineSegment.Token({
                markdown: character,
                marks: styleMarks(node.marks),
                userId: Option.none(),
              }),
          }),
        ]),
    }),
  );

const customEmojiSegments = (node: JSONContent) => {
  const name = Option.getOrElse(
    Option.filter(Option.fromNullable(node.attrs?.name), Predicate.isString),
    () => "emoji",
  );

  return rendered([textSegment(`:${name}:`)]);
};

const referenceChip = (node: JSONContent, context: DiscordRenderContext) =>
  Option.match(referenceTargetOf(node), {
    onNone: () => collapsedInline(node.type ?? "unknown"),
    onSome: (target) => rendered(referenceLineSegments(context, target)),
  });

const videoMomentSegments = (node: JSONContent, context: DiscordRenderContext) =>
  Option.match(Schema.decodeUnknownOption(VideoMomentAttrsSchema)(node.attrs), {
    onNone: () => collapsedInline("videoMoment"),
    onSome: ({ assetId, timeMs }) => {
      const label = formatVideoTimestamp(timeMs);

      return rendered([
        Option.match(Record.get(context.resources.files, assetId), {
          onNone: () => textSegment(label),
          onSome: ({ viewerUrl }) =>
            linkedSegment({
              label,
              url: `${viewerUrl}${videoMomentSearch({ fileUploadId: assetId, timeMs })}`,
            }),
        }),
      ]);
    },
  });

const inlineNode = (node: JSONContent, context: DiscordRenderContext) =>
  Match.value(node.type ?? "unknown").pipe(
    Match.withReturnType<Rendered<InlineSegment>>(),
    Match.when("text", () => rendered<InlineSegment>(textNodeSegments(node))),
    Match.when("hardBreak", () => rendered([InlineSegment.Break()])),
    Match.when("mention", () => mentionSegments(node, context)),
    Match.when("emoji", () => emojiSegments(node)),
    Match.when("customEmoji", () => customEmojiSegments(node)),
    Match.when("externalReference", () => referenceChip(node, context)),
    Match.when("videoMoment", () => videoMomentSegments(node, context)),
    Match.orElse(collapsedInline),
  );

export const inlineSegments = (
  nodes: ReadonlyArray<JSONContent> | undefined,
  context: DiscordRenderContext,
) => combine<InlineSegment>(Array.map(nodes ?? [], (node) => inlineNode(node, context)));

export const nodeInline = (
  node: JSONContent,
  context: DiscordRenderContext,
): Rendered<InlineSegment> =>
  Match.value(node.type ?? "unknown").pipe(
    Match.when(
      (type) => Array.contains(TEXTBLOCK_TYPES, type),
      () => inlineSegments(node.content, context),
    ),
    Match.when(
      () => Array.isNonEmptyReadonlyArray(node.content ?? []),
      () => flattenInline(node.content, context),
    ),
    Match.orElse(collapsedInline),
  );

export const flattenInline = (
  nodes: ReadonlyArray<JSONContent> | undefined,
  context: DiscordRenderContext,
): Rendered<InlineSegment> => {
  const bodies = Array.map(nodes ?? [], (node) => nodeInline(node, context));
  const filled = Array.filter(bodies, (body) => Array.isNonEmptyReadonlyArray(body.items));

  return rendered(
    Array.flatMap(filled, (body, index) =>
      index === 0 ? body.items : [InlineSegment.Break(), ...body.items],
    ),
    Array.flatMap(bodies, (body) => body.unsupported),
  );
};
