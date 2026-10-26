import type { JSONContent } from "@tiptap/core";
import type { Rendered, SlackInlineElement, SlackRenderContext, SlackTextStyle } from "./types.ts";
import { parseLinkUrl } from "@reintersect/effect/links";
import { formatVideoTimestamp, videoMomentSearch } from "@reintersect/effect/schema/videoMoments";
import { Array, Match, Option, pipe, Record, Schema } from "effect";
import {
  type MentionAttrs,
  mentionAttrsOption,
  standardEmojiName,
  VideoMomentAttrsSchema,
} from "#isomorphic/index.ts";
import { lineFormElements } from "./kit.ts";
import { referenceLine } from "./referenceCards.ts";
import { referenceTargetOf } from "./referenceTarget.ts";

const STYLE_MARKS = ["bold", "italic", "strike", "code"] as const;

const MAILTO_URL = /^mailto:[^\s@<>|]+@[^\s@<>|]+$/u;

const SLACK_USER_ID = /^[UW][A-Z0-9]+$/u;

const SLACK_USERGROUP_ID = /^S[A-Z0-9]+$/u;

export const rendered = <A>(
  items: ReadonlyArray<A>,
  unsupported: ReadonlyArray<string> = [],
): Rendered<A> => ({ items, unsupported });

export const combine = <A>(parts: ReadonlyArray<Rendered<A>>) =>
  rendered(
    Array.flatMap(parts, (part) => part.items),
    Array.flatMap(parts, (part) => part.unsupported),
  );

export const humaniseNodeName = (name: string) => {
  const spaced = name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();

  return `${spaced.charAt(0).toUpperCase()}${spaced.slice(1)}`;
};

const styled = (style: SlackTextStyle | undefined) => (style === undefined ? {} : { style });

export const textElement = (text: string, style?: SlackTextStyle): SlackInlineElement => ({
  type: "text",
  text,
  ...styled(style),
});

const isLinkable = (url: string) => Option.isSome(parseLinkUrl(url)) || MAILTO_URL.test(url);

export const linkElement = (
  url: string,
  text: string,
  style?: SlackTextStyle,
): SlackInlineElement =>
  isLinkable(url) ? { type: "link", url, text, ...styled(style) } : textElement(text, style);

const EMPTY_STYLE: SlackTextStyle = {};

const styleOf = (marks: JSONContent["marks"]) => {
  const names = Array.map(marks ?? [], (mark) => mark.type);

  return Array.match(
    Array.filter(STYLE_MARKS, (name) => Array.contains(names, name)),
    {
      onEmpty: () => undefined,
      onNonEmpty: (present) =>
        Array.reduce(
          present,
          EMPTY_STYLE,
          (acc, name): SlackTextStyle => ({ ...acc, [name]: true }),
        ),
    },
  );
};

const hrefOf = (marks: JSONContent["marks"]) =>
  pipe(
    Array.findFirst(marks ?? [], (mark) => mark.type === "link"),
    Option.flatMapNullable((mark) => mark.attrs?.href),
    Option.filter((href): href is string => typeof href === "string" && href.length > 0),
  );

const textNodeElement = (node: JSONContent): SlackInlineElement => {
  const text = node.text ?? "";
  const style = styleOf(node.marks);

  return Option.match(hrefOf(node.marks), {
    onNone: () => textElement(text, style),
    onSome: (url) => linkElement(url, text, style),
  });
};

export const collapsedInline = (name: string) =>
  rendered([textElement(`[${humaniseNodeName(name)}]`)], [name]);

const emojiElement = (node: JSONContent) =>
  pipe(
    Option.fromNullable(node.attrs?.name),
    Option.filter((name): name is string => typeof name === "string" && name.length > 0),
    Option.match({
      onNone: () => collapsedInline("emoji"),
      onSome: (name) =>
        rendered([
          Option.match(standardEmojiName(name), {
            onNone: () => textElement(`:${name}:`),
            onSome: (canonical) => ({ type: "emoji" as const, name: canonical }),
          }),
        ]),
    }),
  );

const slackMentionOf = (attrs: MentionAttrs, context: SlackRenderContext) =>
  pipe(
    Option.liftPredicate(attrs, ({ itemType }) => itemType === "person"),
    Option.flatMap(context.mentionUser),
    Option.flatMap((id) =>
      Option.firstSomeOf([
        Option.map(
          Option.liftPredicate(id, (userId) => SLACK_USER_ID.test(userId)),
          (userId): SlackInlineElement => ({ type: "user", user_id: userId }),
        ),
        Option.map(
          Option.liftPredicate(id, (groupId) => SLACK_USERGROUP_ID.test(groupId)),
          (groupId): SlackInlineElement => ({ type: "usergroup", usergroup_id: groupId }),
        ),
      ]),
    ),
  );

const mentionElement = (node: JSONContent, context: SlackRenderContext) =>
  Option.match(mentionAttrsOption(node.attrs), {
    onNone: () => collapsedInline("mention"),
    onSome: (attrs) =>
      rendered([
        Option.getOrElse(slackMentionOf(attrs, context), () =>
          textElement(context.mentionLabel(attrs)),
        ),
      ]),
  });

const referenceChip = (node: JSONContent, context: SlackRenderContext) =>
  Option.match(referenceTargetOf(node), {
    onNone: () => collapsedInline(node.type ?? "unknown"),
    onSome: (target) => rendered(lineFormElements(referenceLine(context, target))),
  });

const videoMomentElement = (node: JSONContent, context: SlackRenderContext) =>
  Option.match(Schema.decodeUnknownOption(VideoMomentAttrsSchema)(node.attrs), {
    onNone: () => collapsedInline("videoMoment"),
    onSome: ({ assetId, timeMs }) => {
      const label = formatVideoTimestamp(timeMs);

      return rendered([
        Option.match(Record.get(context.resources.files, assetId), {
          onNone: () => textElement(label),
          onSome: ({ viewerUrl }) =>
            linkElement(
              `${viewerUrl}${videoMomentSearch({ fileUploadId: assetId, timeMs })}`,
              label,
            ),
        }),
      ]);
    },
  });

const inlineNode = (node: JSONContent, context: SlackRenderContext): Rendered<SlackInlineElement> =>
  Match.value(node.type ?? "unknown").pipe(
    Match.when("text", () => rendered(node.text ? [textNodeElement(node)] : [])),
    Match.when("hardBreak", () => rendered([textElement("\n")])),
    Match.when("mention", () => mentionElement(node, context)),
    Match.when("emoji", () => emojiElement(node)),
    Match.when("customEmoji", () => rendered([textElement(`:${node.attrs?.name ?? "emoji"}:`)])),
    Match.when("externalReference", () => referenceChip(node, context)),
    Match.when("videoMoment", () => videoMomentElement(node, context)),
    Match.orElse(collapsedInline),
  );

export const inlineElements = (
  nodes: ReadonlyArray<JSONContent> | undefined,
  context: SlackRenderContext,
) => combine(Array.map(nodes ?? [], (node) => inlineNode(node, context)));

export const withBold = (element: SlackInlineElement): SlackInlineElement =>
  element.type === "emoji" ? element : { ...element, style: { ...element.style, bold: true } };
