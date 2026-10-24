import type { ReplyMentionOptions } from "#circleAgent/replyMentions";
import type { VisualTag } from "#circleAgent/visualReply/index";
import type { PrivateTagText, PrivateValueDisplay } from "./types.ts";
import { isSafeLinkHref } from "@reintersect/tiptap/isomorphic";
import { Array, Match, Option, Record, Schema, String } from "effect";
import {
  blockTagNameOf,
  pairedChildren,
  selfClosingChildren,
  tagAttr,
  tagNumber,
} from "#circleAgent/visualReply/tags";
import { chartMarkdown } from "./privateChart.ts";
import {
  asciiMinus,
  displayOf,
  markdownLink,
  markdownTable,
  mdxAttributes,
  projection,
  shownNumber,
  tagText,
} from "./privateMarkup.ts";

const PARAGRAPH_BREAK = /\n\s*\n/;

const DONE_STEP_SUFFIX = " (done)";

const CALLOUT_VARIANTS: Record.ReadonlyRecord<string, string> = {
  info: "info",
  success: "success",
  warning: "warning",
  danger: "danger",
  critical: "danger",
};

const deltaText = (raw: string, display: PrivateValueDisplay) => {
  const trimmed = asciiMinus(String.trim(raw));
  const numeric = Option.filter(
    Schema.decodeUnknownOption(Schema.NumberFromString)(trimmed.replace(/^\+/u, "")),
    Number.isFinite,
  );

  if (trimmed.endsWith("%")) return trimmed;

  return Option.match(numeric, {
    onNone: () => trimmed,
    onSome: (value) => shownNumber({ value, display, signed: true }),
  });
};

const statsMarkdown = (tag: VisualTag, text: PrivateTagText) => {
  const stats = Array.filterMap(selfClosingChildren(tag.inner, "Stat"), ({ attrs }) => {
    const display = displayOf(attrs);
    const value = Option.orElse(
      Option.map(tagNumber(attrs, "value"), (amount) =>
        shownNumber({ value: amount, display, signed: false }),
      ),
      () => text.attr(attrs, "value"),
    );

    return Option.map(
      Option.all({ label: text.attr(attrs, "label"), value }),
      ({ label, value: shown }) =>
        `<Stat${mdxAttributes([
          ["label", Option.some(label)],
          ["value", Option.some(shown)],
          ["delta", Option.map(tagAttr(attrs, "delta"), (raw) => deltaText(raw, display))],
        ])} />`,
    );
  });

  return Option.map(Option.liftPredicate(stats, Array.isNonEmptyReadonlyArray), (shown) =>
    Array.join(["<Stats>", ...shown, "</Stats>"], "\n"),
  );
};

const factsMarkdown = (tag: VisualTag, text: PrivateTagText) => {
  const facts = Array.filterMap(pairedChildren(tag.inner, "Fact"), ({ attrs, inner }) =>
    Option.map(text.clean(inner), (value) => ({
      label: Option.getOrElse(text.attr(attrs, "label"), () => ""),
      value,
    })),
  );

  return Option.map(Option.liftPredicate(facts, Array.isNonEmptyReadonlyArray), (shown) =>
    projection({
      title: text.attr(tag.attrs, "title"),
      summary: text.attr(tag.attrs, "summary"),
      body: markdownTable(
        Array.map(shown, ({ label }) => label),
        [Array.map(shown, ({ value }) => value)],
      ),
    }),
  );
};

const calloutMarkdown = (tag: VisualTag, text: PrivateTagText) => {
  const paragraphs = Array.filterMap(String.split(tag.inner, PARAGRAPH_BREAK), text.clean);
  const body = Array.match(paragraphs, {
    onEmpty: () => Option.getOrElse(text.attr(tag.attrs, "summary"), () => ""),
    onNonEmpty: (shown) => Array.join(shown, "\n\n"),
  });

  return Option.map(Option.liftPredicate(body, String.isNonEmpty), (shown) =>
    Array.join(
      [
        `<Callout${mdxAttributes([
          [
            "variant",
            Option.flatMap(tagAttr(tag.attrs, "tone"), (tone) =>
              Record.get(CALLOUT_VARIANTS, tone),
            ),
          ],
          ["title", text.attr(tag.attrs, "title")],
        ])}>`,
        shown,
        "</Callout>",
      ],
      "\n",
    ),
  );
};

const stepsMarkdown = (tag: VisualTag, text: PrivateTagText) => {
  const steps = Array.filterMap(pairedChildren(tag.inner, "Step"), ({ attrs, inner }) =>
    Option.map(text.clean(inner), (label) => {
      const done = Option.exists(tagAttr(attrs, "state"), (state) => state === "done");
      const title = done ? `${label}${DONE_STEP_SUFFIX}` : label;

      return `<Step${mdxAttributes([["title", Option.some(title)]])}>\n</Step>`;
    }),
  );

  return Option.map(Option.liftPredicate(steps, Array.isNonEmptyReadonlyArray), (shown) =>
    Array.join(["<Steps>", ...shown, "</Steps>"], "\n"),
  );
};

const itemsMarkdown = (tag: VisualTag, text: PrivateTagText) => {
  const lines = Array.filterMap(pairedChildren(tag.inner, "Item"), ({ attrs, inner }) =>
    Option.map(text.clean(inner), (title) => {
      const head = Option.match(Option.filter(tagAttr(attrs, "href"), isSafeLinkHref), {
        onNone: () => title,
        onSome: (url) => markdownLink(title, url),
      });

      return Option.match(text.attr(attrs, "description"), {
        onNone: () => `- ${head}`,
        onSome: (description) => `- ${head} · ${description}`,
      });
    }),
  );

  return Option.map(Option.liftPredicate(lines, Array.isNonEmptyReadonlyArray), (shown) =>
    projection({
      title: text.attr(tag.attrs, "title"),
      summary: text.attr(tag.attrs, "summary"),
      body: Array.join(shown, "\n"),
    }),
  );
};

export const blockTagMarkdown = (tag: VisualTag, mentions: ReplyMentionOptions) => {
  const text = tagText(mentions);
  const shaped = Option.flatMap(blockTagNameOf(tag), (name) =>
    Match.value(name).pipe(
      Match.when("Chart", () => chartMarkdown(tag, text)),
      Match.when("Stats", () => statsMarkdown(tag, text)),
      Match.when("Facts", () => factsMarkdown(tag, text)),
      Match.when("Callout", () => calloutMarkdown(tag, text)),
      Match.when("Steps", () => stepsMarkdown(tag, text)),
      Match.when("Items", () => itemsMarkdown(tag, text)),
      Match.exhaustive,
    ),
  );

  return Option.getOrElse(Option.filter(shaped, String.isNonEmpty), () =>
    Option.getOrElse(
      Option.orElse(text.attr(tag.attrs, "summary"), () => text.clean(tag.inner)),
      () => "",
    ),
  );
};
