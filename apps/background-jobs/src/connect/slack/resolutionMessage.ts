import type { SlackBlock } from "@reintersect/effect/services";
import { m } from "@reintersect/copy/messages";
import {
  clipMrkdwn,
  escapeMrkdwn,
  mrkdwnLink,
  SLACK_FALLBACK_TEXT_CHARS,
} from "@reintersect/tiptap/server";
import { Array, Option, String } from "effect";
import { contentHash } from "#connect/transform";

const RESOLUTION_LINE_MAX_CHARS = 600;

export interface ResolvedMessageOptions {
  readonly title: string;
  readonly summary: string;
  readonly viewUrl: string;
}

const singleLine = (text: string) =>
  Option.liftPredicate(String.trim(text).replace(/\s+/gu, " "), String.isNonEmpty);

const mrkdwnLine = (text: string) =>
  Option.map(singleLine(text), (line) => clipMrkdwn(line, RESOLUTION_LINE_MAX_CHARS));

const viewInFull = (viewUrl: string) => mrkdwnLink(viewUrl, m.connect_slack_view_in_full());

const withHash = (text: string, blocks: ReadonlyArray<SlackBlock>) => ({
  text,
  blocks,
  hash: contentHash({ text, blocks }),
});

export const renderResolvedMessage = ({ title, summary, viewUrl }: ResolvedMessageOptions) => {
  const body = [
    ...Array.map(Option.toArray(mrkdwnLine(title)), (line) => `*${line}*`),
    ...Option.toArray(mrkdwnLine(summary)),
  ];
  const blocks = [
    { type: "header", text: { type: "plain_text", text: m.connect_slack_resolved_heading() } },
    ...Array.match(body, {
      onEmpty: () => [],
      onNonEmpty: (lines) => [
        { type: "section", text: { type: "mrkdwn", text: Array.join(lines, "\n") } },
      ],
    }),
    { type: "section", text: { type: "mrkdwn", text: viewInFull(viewUrl) } },
  ];
  const fallback = Option.match(singleLine(title), {
    onNone: () => m.connect_slack_resolved_heading(),
    onSome: (line) => m.connect_slack_resolved_fallback({ title: line }),
  });

  return withHash(clipMrkdwn(fallback, SLACK_FALLBACK_TEXT_CHARS), blocks);
};

export const renderReopenedMessage = (viewUrl: string) => {
  const reopened = escapeMrkdwn(m.connect_slack_reopened());

  return withHash(reopened, [
    {
      type: "context",
      elements: [{ type: "mrkdwn", text: `${reopened} · ${viewInFull(viewUrl)}` }],
    },
  ]);
};
