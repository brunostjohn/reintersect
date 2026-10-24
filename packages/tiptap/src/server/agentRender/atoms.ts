import type { PollAttrs } from "#isomorphic/index.ts";
import type { PollOptionView, PollView, RenderContext, TagAttributes } from "./types.ts";
import { Array, DateTime, Either, Option, pipe, Schema } from "effect";
import {
  decodeAgentBlockAttrs,
  decodeIntegrationBlockAttrs,
  PollAttrsSchema,
} from "#isomorphic/index.ts";
import {
  bodyTag,
  capBody,
  escapeClosingTags,
  firstPresent,
  presentText,
  selfClosingTag,
} from "./tags.ts";

const APP_BLOCK_TAG = "AppBlock";

const POLL_TAG = "Poll";

interface AppBlockOptions {
  readonly attributes: TagAttributes;
  readonly text: string;
}

interface PollTagOptions {
  readonly attributes: TagAttributes;
  readonly lines: ReadonlyArray<string>;
}

const atomBody = (text: string) => escapeClosingTags(capBody(text));

export const agentBlockTag = (attrs: unknown, { lookups }: RenderContext) =>
  Either.match(decodeAgentBlockAttrs(attrs), {
    onLeft: () => "",
    onRight: ({ kind, id }) =>
      pipe(
        Option.fromNullable(lookups.agentBlock),
        Option.flatMap((find) => find({ kind, id })),
        Option.match({
          onNone: () => selfClosingTag("AgentBlock", { kind, id, stale: "true" }),
          onSome: ({ title, status, result }) =>
            selfClosingTag("AgentBlock", {
              kind,
              id,
              title: presentText(title),
              status: presentText(status),
              result: Option.getOrUndefined(Option.map(Option.fromNullable(result), capBody)),
            }),
        }),
      ),
  });

const appBlock = ({ attributes, text }: AppBlockOptions) =>
  bodyTag({ name: APP_BLOCK_TAG, attributes, body: atomBody(text) });

export const appBlockTag = (attrs: unknown, { lookups }: RenderContext) =>
  Either.match(decodeIntegrationBlockAttrs(attrs), {
    onLeft: () => "",
    onRight: ({ blockId, appId, blockType, title, summary }) =>
      pipe(
        Option.fromNullable(lookups.integrationBlock),
        Option.flatMap((find) => find(blockId)),
        Option.match({
          onNone: () =>
            appBlock({
              attributes: { blockId, appId, type: blockType, title, stale: "true" },
              text: summary,
            }),
          onSome: (view) =>
            appBlock({
              attributes: {
                blockId,
                app: view.appName,
                appId,
                type: blockType,
                title: firstPresent([view.title, title]),
              },
              text: view.text,
            }),
        }),
      ),
  });

const deadline = (closesAt: number | null) =>
  pipe(
    Option.fromNullable(closesAt),
    Option.map((millis) => DateTime.formatIso(DateTime.unsafeMake(millis))),
    Option.getOrUndefined,
  );

const choice = ({ allowMultiple }: PollAttrs) => (allowMultiple ? "multiple" : "single");

const voteCount = (votes: number) => (votes === 1 ? "1 vote" : `${votes} votes`);

const optionLine = ({ label, votes, voters }: PollOptionView) =>
  Array.match(voters, {
    onEmpty: () => `- ${label} (${voteCount(votes)})`,
    onNonEmpty: (names) => `- ${label} (${voteCount(votes)}: ${Array.join(names, ", ")})`,
  });

const pollTagOf = ({ attributes, lines }: PollTagOptions) =>
  bodyTag({ name: POLL_TAG, attributes, body: atomBody(Array.join(lines, "\n")) });

const livePoll = (poll: PollAttrs, view: PollView) =>
  pollTagOf({
    attributes: {
      id: poll.id,
      choice: choice(poll),
      closes: firstPresent([view.closesAt, deadline(poll.closesAt)]),
      closed: view.closed ? "true" : undefined,
    },
    lines: [view.question, ...Array.map(view.options, optionLine)],
  });

const stalePoll = (poll: PollAttrs) =>
  pollTagOf({
    attributes: {
      id: poll.id,
      choice: choice(poll),
      closes: deadline(poll.closesAt),
      stale: "true",
    },
    lines: [poll.question, ...Array.map(poll.options, ({ label }) => `- ${label}`)],
  });

export const pollTag = (attrs: unknown, { lookups }: RenderContext) =>
  Option.match(Schema.decodeUnknownOption(PollAttrsSchema)(attrs), {
    onNone: () => "",
    onSome: (poll) =>
      pipe(
        Option.fromNullable(lookups.poll),
        Option.flatMap((find) => find(poll.id)),
        Option.match({
          onNone: () => stalePoll(poll),
          onSome: (view) => livePoll(poll, view),
        }),
      ),
  });
