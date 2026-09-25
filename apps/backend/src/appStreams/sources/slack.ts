import type {
  SlackActionElement,
  SlackAttachment,
  SlackBlock,
  SlackContextElement,
  SlackPayload,
  SlackText,
} from "./types";
import { firstLineTitle } from "@reintersect/tiptap/server";
import { Array, DateTime, Effect, Match, Option, Predicate, pipe, Schema, String } from "effect";
import { AppStreamInvalidPayloadError } from "#appStreams/errors";
import { type AppStreamEvent, AppStreamEventBody } from "#appStreams/types";
import { markdownLink, mrkdwnToMarkdown } from "./mrkdwn";
import { SlackPayloadSchema } from "./slackPayload";

const SLACK_CONTENT_KEYS = ["text", "blocks", "attachments"];
const PERSONA_NAME_MAX_LENGTH = 80;
const AVATAR_URL = /^https:\/\/\S{1,2040}$/i;
const FIELD_TITLE = /^\*(.+)\*$/;

const nonEmpty = (parts: ReadonlyArray<string>) => Array.filter(parts, String.isNonEmpty);

const textOf = (text: SlackText) =>
  text.type === "plain_text" ? text.text.trim() : mrkdwnToMarkdown(text.text);

const fieldLine = (title: string, value: string) => {
  const indented = value.replaceAll("\n", "\n  ");

  return String.isNonEmpty(title) ? `- **${title}:** ${indented}` : `- ${indented}`;
};

const sectionField = (field: SlackText) => {
  const newline = field.text.indexOf("\n");

  if (field.type === "plain_text" || newline === -1) return fieldLine("", textOf(field));

  return fieldLine(
    mrkdwnToMarkdown(field.text.slice(0, newline).trim().replace(FIELD_TITLE, "$1")),
    mrkdwnToMarkdown(field.text.slice(newline + 1)),
  );
};

const contextElementText = Match.type<SlackContextElement>().pipe(
  Match.discriminators("type")({ mrkdwn: textOf, plain_text: textOf }),
  Match.orElse(() => ""),
);

const actionLink = Match.type<SlackActionElement>().pipe(
  Match.discriminators("type")({
    button: (button) =>
      pipe(
        Option.all([Option.fromNullable(button.text), Option.fromNullable(button.url)]),
        Option.match({
          onNone: () => "",
          onSome: ([label, url]) => markdownLink(label.text.trim(), url),
        }),
      ),
  }),
  Match.orElse(() => ""),
);

const renderBlock = Match.type<SlackBlock>().pipe(
  Match.discriminatorsExhaustive("type")({
    section: (section) =>
      pipe(
        [
          Option.match(Option.fromNullable(section.text), { onNone: () => "", onSome: textOf }),
          pipe(section.fields ?? [], Array.map(sectionField), Array.join("\n")),
        ],
        nonEmpty,
        Array.join("\n\n"),
      ),
    header: (header) => pipe(header.text.text.trim(), (text) => (text ? `## ${text}` : "")),
    context: (context) =>
      pipe(context.elements, Array.map(contextElementText), nonEmpty, Array.join(" · ")),
    divider: () => "---",
    image: (image) => markdownLink(image.alt_text?.trim() || "Image", image.image_url),
    actions: (actions) =>
      pipe(actions.elements, Array.map(actionLink), nonEmpty, Array.join(" · ")),
    unknown: () => "",
  }),
);

const footerLine = (attachment: SlackAttachment) =>
  pipe(
    [
      pipe(Option.fromNullable(attachment.footer), Option.map(mrkdwnToMarkdown)),
      pipe(
        Option.fromNullable(attachment.ts),
        Option.map((ts) => globalThis.Number(ts) * 1000),
        Option.flatMap(DateTime.make),
        Option.map(DateTime.formatIso),
      ),
    ],
    Array.getSomes,
    nonEmpty,
    Array.join(" · "),
  );

const titleLine = ({ title, title_link }: SlackAttachment) =>
  pipe(
    Option.fromNullable(title),
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
    Option.map((text) =>
      Option.match(Option.fromNullable(title_link), {
        onNone: () => `**${text}**`,
        onSome: (link) => `**${markdownLink(text, link)}**`,
      }),
    ),
    Option.getOrElse(() => ""),
  );

const authorLine = ({ author_name, author_link }: SlackAttachment) =>
  pipe(
    Option.fromNullable(author_name),
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
    Option.map((name) =>
      Option.match(Option.fromNullable(author_link), {
        onNone: () => name,
        onSome: (link) => markdownLink(name, link),
      }),
    ),
    Option.getOrElse(() => ""),
  );

const renderAttachment = (attachment: SlackAttachment) => {
  const rendered = nonEmpty([
    authorLine(attachment),
    titleLine(attachment),
    mrkdwnToMarkdown(attachment.text ?? ""),
    pipe(
      attachment.fields ?? [],
      Array.map((field) =>
        fieldLine(field.title?.trim() ?? "", mrkdwnToMarkdown(field.value ?? "")),
      ),
      Array.join("\n"),
    ),
    attachment.image_url ? markdownLink("Image", attachment.image_url) : "",
    footerLine(attachment),
  ]);
  const quoted = pipe(
    Array.isNonEmptyReadonlyArray(rendered)
      ? rendered
      : nonEmpty([mrkdwnToMarkdown(attachment.fallback ?? "")]),
    Array.join("\n\n"),
    String.split("\n"),
    Array.map((line) => (line ? `> ${line}` : ">")),
    Array.join("\n"),
  );

  return pipe(
    [mrkdwnToMarkdown(attachment.pretext ?? ""), quoted === ">" ? "" : quoted],
    nonEmpty,
    Array.join("\n\n"),
  );
};

const mainText = ({ text, mrkdwn }: SlackPayload) =>
  mrkdwn === false ? (text ?? "").trim() : mrkdwnToMarkdown(text ?? "");

const slackToMarkdown = (payload: SlackPayload) => {
  const blocks = pipe(payload.blocks ?? [], Array.map(renderBlock), nonEmpty);

  return pipe(
    Array.isNonEmptyReadonlyArray(blocks) ? blocks : [mainText(payload)],
    Array.appendAll(Array.map(payload.attachments ?? [], renderAttachment)),
    nonEmpty,
    Array.join("\n\n"),
  );
};

export const isSlackPayload = (json: unknown) =>
  Array.some(SLACK_CONTENT_KEYS, (key) => Predicate.hasProperty(json, key));

export const decodeSlackStreamEvent = Effect.fn("appStreams.decodeSlack")(function* (
  json: unknown,
) {
  const payload = yield* Schema.decodeUnknown(SlackPayloadSchema)(json).pipe(
    Effect.catchTag("ParseError", () =>
      Effect.fail(new AppStreamInvalidPayloadError({ reason: "unrecognized-payload" })),
    ),
  );
  const markdown = slackToMarkdown(payload);

  if (String.isEmpty(markdown)) {
    return yield* new AppStreamInvalidPayloadError({ reason: "empty" });
  }

  return {
    source: "slack",
    title: pipe(Option.some(firstLineTitle(markdown)), Option.filter(String.isNonEmpty)),
    body: AppStreamEventBody.Markdown({ markdown }),
    threadKey: Option.none(),
    persona: {
      displayName: pipe(
        Option.fromNullable(payload.username),
        Option.map((name) => name.trim().slice(0, PERSONA_NAME_MAX_LENGTH).trim()),
        Option.filter(String.isNonEmpty),
      ),
      avatarUrl: pipe(
        Option.fromNullable(payload.icon_url),
        Option.filter((url) => AVATAR_URL.test(url)),
      ),
    },
    idempotencyKey: Option.none(),
  } satisfies AppStreamEvent;
});
