import type { JSONContent } from "@tiptap/core";
import type { ReplyMentionOptions } from "#circleAgent/replyMentions";
import type { BlockDraft, TagAttrs, TagChild, VisualBlockTagName, VisualTag } from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { isSafeLinkHref, paragraphNode, textNode } from "@reintersect/tiptap/isomorphic";
import { BLOCK_UI_CATALOG_VERSION } from "@reintersect/tiptap/isomorphic/blockUi";
import { Array, Match, Option, Record, Schema, String } from "effect";
import { mentionTagsAsText } from "#circleAgent/replyMentions";
import { scrubDashes } from "#voice/scrub";
import {
  blockTagNameOf,
  pairedChildren,
  selfClosingChildren,
  strippedText,
  tagAttr,
  tagNumber,
} from "./tags.ts";

type Line = ReadonlyArray<JSONContent>;

const HARD_BREAK: JSONContent = { type: "hardBreak" };

const DEFAULT_TITLES: Record.ReadonlyRecord<VisualBlockTagName, () => string> = {
  Chart: m.circle_agent_blocks_title_chart,
  Stats: m.circle_agent_blocks_title_stats,
  Facts: m.circle_agent_blocks_title_facts,
  Callout: m.circle_agent_blocks_title_callout,
  Steps: m.circle_agent_blocks_title_steps,
  Items: m.circle_agent_blocks_title_items,
};

const PARAGRAPH_BREAK = /\n\s*\n/;

const text = (value: string) => ({ type: "text", text: value });

const MARKDOWN_LINK = /\[([^\]\n]+)\]\((\S+?)\)/g;

const withoutLinks = (value: string) => value.replace(MARKDOWN_LINK, "$1");

const plainNodes = (value: string) => (String.isEmpty(value) ? [] : [text(value)]);

const linkNode = (label: string, href: string) =>
  isSafeLinkHref(href) ? textNode(label, [{ type: "link", attrs: { href } }]) : text(label);

const linkedNodes = (shown: string) => {
  const { nodes, cursor } = Array.reduce(
    Array.fromIterable(shown.matchAll(MARKDOWN_LINK)),
    { nodes: Array.empty<JSONContent>(), cursor: 0 },
    (state, match) => ({
      nodes: [
        ...state.nodes,
        ...plainNodes(shown.slice(state.cursor, match.index)),
        linkNode(match[1] ?? "", match[2] ?? ""),
      ],
      cursor: match.index + match[0].length,
    }),
  );

  return [...nodes, ...plainNodes(shown.slice(cursor))];
};

const inline = (value: Option.Option<string>) =>
  Option.match(value, { onNone: () => [], onSome: (shown) => [text(withoutLinks(shown))] });

const linkedInline = (value: Option.Option<string>) =>
  Option.match(value, { onNone: () => [], onSome: linkedNodes });

const cleaned = (raw: string, mentions: ReplyMentionOptions) =>
  Option.liftPredicate(
    scrubDashes(strippedText(mentionTagsAsText(raw, mentions))),
    String.isNonEmpty,
  );

const attrText = (attrs: TagAttrs, name: string, mentions: ReplyMentionOptions) =>
  Option.flatMap(tagAttr(attrs, name), (raw) => cleaned(raw, mentions));

const rawAttr = (attrs: TagAttrs, name: string) => Option.getOrElse(tagAttr(attrs, name), () => "");

const shownAttr = (attrs: TagAttrs, name: string, mentions: ReplyMentionOptions) =>
  Option.getOrElse(attrText(attrs, name, mentions), () => "");

const joinedLine = (parts: ReadonlyArray<string>, separator: string) =>
  Array.match(Array.filter(parts, String.isNonEmpty), {
    onEmpty: () => [],
    onNonEmpty: (shown) => [textNode(Array.join(shown, separator))],
  });

const unitSuffix = (attrs: TagAttrs) =>
  Option.match(tagAttr(attrs, "unit"), { onNone: () => "", onSome: (unit) => ` ${unit}` });

const chartShape = (tag: VisualTag, mentions: ReplyMentionOptions) => {
  const series = Array.map(pairedChildren(tag.inner, "Series"), (entry) => ({
    entry,
    points: selfClosingChildren(entry.inner, "Point"),
  }));

  return {
    body: {
      type: "uiChart",
      attrs: {
        ...Record.getSomes({
          kind: tagAttr(tag.attrs, "type"),
          title: attrText(tag.attrs, "title", mentions),
          format: tagAttr(tag.attrs, "format"),
          unit: tagAttr(tag.attrs, "unit"),
          currency: tagAttr(tag.attrs, "currency"),
        }),
        series: Array.map(series, ({ entry, points }) => ({
          ...Record.getSomes({ name: attrText(entry.attrs, "name", mentions) }),
          points: Array.map(points, (point) =>
            Record.getSomes<string, string | number>({
              label: attrText(point.attrs, "label", mentions),
              value: tagNumber(point.attrs, "value"),
            }),
          ),
        })),
      },
    },
    lines: [
      joinedLine([shownAttr(tag.attrs, "title", mentions)], ""),
      ...Array.map(series, ({ entry, points }) =>
        joinedLine(
          [
            Option.match(attrText(entry.attrs, "name", mentions), {
              onNone: () => "",
              onSome: (name) => `${name}:`,
            }),
            Array.join(
              Array.map(
                points,
                ({ attrs }) =>
                  `${shownAttr(attrs, "label", mentions)} ${rawAttr(attrs, "value")}${unitSuffix(tag.attrs)}`,
              ),
              ", ",
            ),
          ],
          " ",
        ),
      ),
    ],
  };
};

const deltaValue = (raw: string) =>
  Option.filter(
    Schema.decodeUnknownOption(Schema.NumberFromString)(raw.replace(/^\+/, "").replace(/%$/, "")),
    Number.isFinite,
  );

const deltaAttrs = (attrs: TagAttrs) =>
  Option.match(tagAttr(attrs, "delta"), {
    onNone: () => ({}),
    onSome: (raw) => ({
      delta: {
        ...Record.getSomes<string, string | number>({
          value: deltaValue(raw),
          goodWhen: tagAttr(attrs, "goodWhen"),
        }),
        ...(raw.endsWith("%") ? { percent: true } : {}),
      },
    }),
  });

const statsShape = (tag: VisualTag, mentions: ReplyMentionOptions) => {
  const stats = selfClosingChildren(tag.inner, "Stat");

  return {
    body: {
      type: "uiMetrics",
      content: Array.map(stats, ({ attrs }) => ({
        type: "uiMetric",
        attrs: {
          ...Record.getSomes<string, string | number>({
            label: attrText(attrs, "label", mentions),
            value: tagNumber(attrs, "value"),
            format: tagAttr(attrs, "format"),
            unit: tagAttr(attrs, "unit"),
            currency: tagAttr(attrs, "currency"),
          }),
          ...deltaAttrs(attrs),
        },
      })),
    },
    lines: Array.map(stats, ({ attrs }) =>
      joinedLine(
        [
          `${shownAttr(attrs, "label", mentions)}: ${rawAttr(attrs, "value")}${unitSuffix(attrs)}`,
          Option.match(tagAttr(attrs, "delta"), { onNone: () => "", onSome: (d) => `(${d})` }),
        ],
        " ",
      ),
    ),
  };
};

const factsShape = (tag: VisualTag, mentions: ReplyMentionOptions) => {
  const facts = pairedChildren(tag.inner, "Fact");

  return {
    body: {
      type: "uiFacts",
      content: Array.map(facts, ({ attrs, inner }) => ({
        type: "uiFact",
        attrs: Record.getSomes({ label: attrText(attrs, "label", mentions) }),
        content: linkedInline(cleaned(inner, mentions)),
      })),
    },
    lines: Array.map(facts, ({ attrs, inner }) =>
      joinedLine(
        [
          shownAttr(attrs, "label", mentions),
          withoutLinks(Option.getOrElse(cleaned(inner, mentions), () => "")),
        ],
        ": ",
      ),
    ),
  };
};

const toneOf = (tone: string) => (tone === "critical" ? "danger" : tone);

const calloutShape = (tag: VisualTag, mentions: ReplyMentionOptions) => {
  const paragraphs = Array.filterMap(String.split(tag.inner, PARAGRAPH_BREAK), (part) =>
    cleaned(part, mentions),
  );

  return {
    body: {
      type: "uiCallout",
      attrs: Record.getSomes({
        tone: Option.map(tagAttr(tag.attrs, "tone"), toneOf),
        title: attrText(tag.attrs, "title", mentions),
      }),
      content: Array.map(paragraphs, (paragraph) => ({
        type: "uiText",
        content: [text(paragraph)],
      })),
    },
    lines: [
      joinedLine([shownAttr(tag.attrs, "title", mentions)], ""),
      ...Array.map(paragraphs, (paragraph) => [textNode(paragraph)]),
    ],
  };
};

const stepStateOf = (state: Option.Option<string>) =>
  Option.match(state, {
    onNone: () => "queued",
    onSome: (value) =>
      Match.value(value).pipe(
        Match.when("done", () => "done"),
        Match.when("active", () => "running"),
        Match.when("todo", () => "queued"),
        Match.orElse(() => value),
      ),
  });

const stepsShape = (tag: VisualTag, mentions: ReplyMentionOptions) => {
  const steps = pairedChildren(tag.inner, "Step");

  return {
    body: {
      type: "uiSteps",
      content: Array.map(steps, ({ attrs, inner }) => ({
        type: "uiStep",
        attrs: {
          ...Record.getSomes({ label: cleaned(inner, mentions) }),
          state: stepStateOf(tagAttr(attrs, "state")),
        },
      })),
    },
    lines: Array.map(steps, ({ attrs, inner }, index) =>
      joinedLine(
        [
          `${index + 1}.`,
          Option.getOrElse(cleaned(inner, mentions), () => ""),
          Option.exists(tagAttr(attrs, "state"), (state) => state === "done") ? "(done)" : "",
        ],
        " ",
      ),
    ),
  };
};

const itemLine = ({ attrs, inner }: TagChild, mentions: ReplyMentionOptions) => {
  const title = withoutLinks(Option.getOrElse(cleaned(inner, mentions), () => ""));
  const href = Option.filter(tagAttr(attrs, "href"), isSafeLinkHref);
  const description = Option.match(attrText(attrs, "description", mentions), {
    onNone: () => [],
    onSome: (shown) => [textNode(` · ${shown}`)],
  });

  return String.isEmpty(title)
    ? []
    : [
        Option.match(href, {
          onNone: () => textNode(title),
          onSome: (url) => textNode(title, [{ type: "link", attrs: { href: url } }]),
        }),
        ...description,
      ];
};

const itemsShape = (tag: VisualTag, mentions: ReplyMentionOptions) => {
  const items = pairedChildren(tag.inner, "Item");

  return {
    body: {
      type: "uiItemList",
      content: Array.map(items, ({ attrs, inner }) => ({
        type: "uiItem",
        attrs: Record.getSomes({ href: tagAttr(attrs, "href") }),
        content: [
          { type: "uiItemTitle", content: inline(cleaned(inner, mentions)) },
          ...Option.match(attrText(attrs, "description", mentions), {
            onNone: () => [],
            onSome: (shown) => [{ type: "uiItemDescription", content: [text(shown)] }],
          }),
        ],
      })),
    },
    lines: Array.map(items, (item) => itemLine(item, mentions)),
  };
};

const shapeOf = (name: VisualBlockTagName, tag: VisualTag, mentions: ReplyMentionOptions) =>
  Match.value(name).pipe(
    Match.when("Chart", () => chartShape(tag, mentions)),
    Match.when("Stats", () => statsShape(tag, mentions)),
    Match.when("Facts", () => factsShape(tag, mentions)),
    Match.when("Callout", () => calloutShape(tag, mentions)),
    Match.when("Steps", () => stepsShape(tag, mentions)),
    Match.when("Items", () => itemsShape(tag, mentions)),
    Match.exhaustive,
  );

const projection = (lines: ReadonlyArray<Line>, summary: Option.Option<string>) => {
  const filled = Array.filter(lines, (line) => line.length > 0);
  const shown: ReadonlyArray<Line> = Array.isNonEmptyReadonlyArray(filled)
    ? filled
    : Array.map(Option.toArray(summary), (value) => [textNode(value)]);

  return Array.match(shown, {
    onEmpty: () => [],
    onNonEmpty: (rows) => [paragraphNode(Array.flatten(Array.intersperse(rows, [HARD_BREAK])))],
  });
};

export const blockDraft = (tag: VisualTag, mentions: ReplyMentionOptions) =>
  Option.map(blockTagNameOf(tag), (name): BlockDraft => {
    const { body, lines } = shapeOf(name, tag, mentions);
    const summary = attrText(tag.attrs, "summary", mentions);

    return {
      blockType: String.toLowerCase(name),
      title: Option.getOrElse(attrText(tag.attrs, "title", mentions), DEFAULT_TITLES[name]),
      summary,
      tree: {
        type: "uiBlock",
        attrs: { catalog: BLOCK_UI_CATALOG_VERSION, ...Record.getSomes({ summary }) },
        content: [body],
      },
      fallback: projection(lines, summary),
    };
  });
