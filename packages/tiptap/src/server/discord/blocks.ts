import type { JSONContent } from "@tiptap/core";
import type { DiscordRenderContext, LinePrefix, Rendered, UnitGap } from "./types.ts";
import { Array, Match, Option, Predicate } from "effect";
import { quoteCaption } from "#isomorphic/index.ts";
import { humaniseNodeName } from "#server/slack/inline.ts";
import { referenceTargetOf } from "#server/slack/referenceTarget.ts";
import { integrationBlockUnits, mediaUnits, pollUnits, tableUnits } from "./cards.ts";
import { combine, flattenInline, inlineSegments, nodeInline, rendered } from "./inline.ts";
import { referenceLineSegments } from "./references.ts";
import { InlineSegment, textSegment } from "./segments.ts";
import { DiscordUnit, inlineUnits } from "./units.ts";

const DROPPED_NODES: ReadonlyArray<string> = [
  "imagePlaceholder",
  "filePlaceholder",
  "videoPlaceholder",
  "agentBlock",
  "horizontalRule",
];

const LIST_TYPES: ReadonlyArray<string> = ["bulletList", "orderedList"];

const MAX_LIST_DEPTH = 2;

const LIST_INDENT = "  ";

const MAX_HEADING_LEVEL = 3;

const QUOTE_PREFIX: LinePrefix = { first: "> ", rest: "> " };

const collapsedUnits = (name: string) =>
  rendered(
    inlineUnits({ gap: "paragraph", segments: [textSegment(`· ${humaniseNodeName(name)}`)] }),
    [name],
  );

const regap = (unit: DiscordUnit, gap: UnitGap) =>
  DiscordUnit.$match(unit, {
    Inline: (inline) => DiscordUnit.Inline({ ...inline, gap }),
    Fence: (fence) => DiscordUnit.Fence({ ...fence, gap }),
  });

const unitsOf = (inline: Rendered<InlineSegment>, prefix?: LinePrefix) =>
  rendered(inlineUnits({ gap: "paragraph", prefix, segments: inline.items }), inline.unsupported);

const headingUnits = (node: JSONContent, context: DiscordRenderContext) => {
  const inline = inlineSegments(node.content, context);
  const level = Option.getOrElse(
    Option.liftPredicate(node.attrs?.level, Predicate.isNumber),
    () => 1,
  );
  const hashes = `${"#".repeat(Math.min(Math.max(level, 1), MAX_HEADING_LEVEL))} `;
  const segments = Array.map(inline.items, (segment) =>
    segment._tag === "Break" ? textSegment(" ") : segment,
  );

  return unitsOf(rendered(segments, inline.unsupported), { first: hashes, rest: hashes });
};

const captionedQuote = (node: JSONContent, context: DiscordRenderContext) => {
  const body = flattenInline(node.content, context);
  const caption = textSegment(quoteCaption(node.attrs));

  return unitsOf(
    rendered(
      Array.isNonEmptyReadonlyArray(body.items)
        ? [caption, InlineSegment.Break(), ...body.items]
        : [caption],
      body.unsupported,
    ),
    QUOTE_PREFIX,
  );
};

const plainTextOf = (node: JSONContent): string =>
  node.type === "text"
    ? (node.text ?? "")
    : Array.join(Array.map(node.content ?? [], plainTextOf), "");

const codeUnits = (node: JSONContent) => {
  const code = plainTextOf(node);
  const language = Option.getOrElse(
    Option.liftPredicate(node.attrs?.language, Predicate.isString),
    () => "",
  );

  return rendered(
    code.length > 0
      ? [DiscordUnit.Fence({ gap: "paragraph", language, lines: code.split("\n") })]
      : [],
  );
};

interface ListUnitsOptions {
  readonly list: JSONContent;
  readonly depth: number;
  readonly context: DiscordRenderContext;
}

const listUnits = ({ list, depth, context }: ListUnitsOptions): Rendered<DiscordUnit> => {
  const start = Option.getOrElse(
    Option.liftPredicate(list.attrs?.start, Predicate.isNumber),
    () => 1,
  );
  const indent = LIST_INDENT.repeat(Math.min(depth, MAX_LIST_DEPTH));

  return combine(
    Array.map(list.content ?? [], (item, index) => {
      const marker = list.type === "orderedList" ? `${start + index}.` : "-";
      const hanging = `${indent}${" ".repeat(marker.length + 1)}`;

      return combine(
        Array.map(item.content ?? [], (child, position) => {
          if (Array.contains(LIST_TYPES, child.type ?? "")) {
            return listUnits({ list: child, depth: depth + 1, context });
          }

          const inline = nodeInline(child, context);
          const first = position === 0 ? `${indent}${marker} ` : hanging;

          return rendered(
            inlineUnits({ gap: "line", prefix: { first, rest: hanging }, segments: inline.items }),
            inline.unsupported,
          );
        }),
      );
    }),
  );
};

const topListUnits = (list: JSONContent, context: DiscordRenderContext) => {
  const units = listUnits({ list, depth: 0, context });

  return rendered(
    Array.map(units.items, (unit, index) => (index === 0 ? regap(unit, "paragraph") : unit)),
    units.unsupported,
  );
};

const referenceUnits = (node: JSONContent, context: DiscordRenderContext) =>
  Option.match(referenceTargetOf(node), {
    onNone: () => collapsedUnits("referenceBlock"),
    onSome: (target) =>
      rendered(inlineUnits({ gap: "paragraph", segments: referenceLineSegments(context, target) })),
  });

export const nodeUnits = (node: JSONContent, context: DiscordRenderContext) =>
  Match.value(node.type ?? "unknown").pipe(
    Match.withReturnType<Rendered<DiscordUnit>>(),
    Match.when(
      (type) => Array.contains(DROPPED_NODES, type),
      () => rendered([]),
    ),
    Match.when("paragraph", () => unitsOf(inlineSegments(node.content, context))),
    Match.when("heading", () => headingUnits(node, context)),
    Match.when(
      (type) => Array.contains(LIST_TYPES, type),
      () => topListUnits(node, context),
    ),
    Match.when("blockquote", () => unitsOf(flattenInline(node.content, context), QUOTE_PREFIX)),
    Match.when("quote", () => captionedQuote(node, context)),
    Match.when("codeBlock", () => codeUnits(node)),
    Match.when("table", () => tableUnits(node)),
    Match.when("poll", (type) => Option.getOrElse(pollUnits(node), () => collapsedUnits(type))),
    Match.when("referenceBlock", () => referenceUnits(node, context)),
    Match.when("integrationBlock", (type) =>
      Option.getOrElse(integrationBlockUnits(node, context), () => collapsedUnits(type)),
    ),
    Match.when("image", () => mediaUnits({ context, node, kind: "image" })),
    Match.when("file", () => mediaUnits({ context, node, kind: "file" })),
    Match.when("video", () => mediaUnits({ context, node, kind: "video" })),
    Match.orElse(collapsedUnits),
  );
