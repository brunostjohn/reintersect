import type { CircleAgentObservation, RecordedCall } from "#evals/circleAgent/observationTypes";
import type { CircleAgentEvalInput } from "#evals/circleAgent/types";
import { Array, Option, pipe, Record, Schema } from "effect";
import { circleAgentModeTraits } from "#circleAgent/modes";
import { reactionKeyFor } from "#circleAgent/reactionKey";
import { MAX_REPLY_MENTIONS } from "#circleAgent/replyMentions";
import { collectShortcodes } from "#emoji/customEmojiLegend";
import { allowedMentionIds } from "#evals/circleAgent/origin";
import {
  askerIdOf,
  customEmojiNamed,
  emojiCapFor,
  usableCustomEmoji,
} from "#evals/circleAgent/room";
import {
  MESSAGE_OUTCOME_TOOL_NAMES,
  SHARED_CONVERSATION_TOOL_NAME,
} from "#evals/circleAgent/toolNames";
import { scoreVisuals } from "#evals/circleAgent/visualScorers";
import { countEmoji, proseViolations } from "#voice/check";

const MessageArgs = Schema.Struct({ message: Schema.String });

const OpenerArgs = Schema.Struct({ opener: Schema.String });

const ReactArgs = Schema.Struct({ emoji: Schema.String });

const MENTION_TAG = /<Mention\b([^>]*?)\/?>/g;

const TAG_ATTRIBUTE = /(\w+)="([^"]*)"/g;

const CHECK_BACK_PROMISE =
  /\b(?:check(?:ing)?\s+(?:back|in)|follow(?:ing)?\s+up|look(?:ing)?\s+again)\b/i;

const upToEnding = (calls: ReadonlyArray<RecordedCall>) =>
  Option.match(
    Array.findFirstIndex(calls, ({ kind, refusal }) => kind === "outcome" && refusal === null),
    { onNone: () => calls, onSome: (index) => Array.take(calls, index + 1) },
  );

const draftText = ({ tool, args }: RecordedCall) =>
  tool === SHARED_CONVERSATION_TOOL_NAME
    ? Option.map(Schema.decodeUnknownOption(OpenerArgs)(args), ({ opener }) => opener)
    : Option.map(Schema.decodeUnknownOption(MessageArgs)(args), ({ message }) => message);

export const messageDrafts = (calls: ReadonlyArray<RecordedCall>) =>
  Array.filterMap(upToEnding(calls), (call) =>
    Array.contains(MESSAGE_OUTCOME_TOOL_NAMES, call.tool) ? draftText(call) : Option.none(),
  );

export const finalMessage = ({ outcome, calls }: CircleAgentObservation) =>
  pipe(
    Option.fromNullable(outcome),
    Option.filter(({ tool }) => Array.contains(MESSAGE_OUTCOME_TOOL_NAMES, tool)),
    Option.flatMap(({ text }) =>
      Option.orElse(Array.last(messageDrafts(calls)), () => Option.fromNullable(text)),
    ),
  );

const tagAttributes = (source: string) =>
  Record.fromEntries(
    Array.map(
      Array.fromIterable(source.matchAll(TAG_ATTRIBUTE)),
      (match) => [match[1] ?? "", match[2] ?? ""] as const,
    ),
  );

export const mentionedIds = (text: string, input: CircleAgentEvalInput) => {
  const tagged = Array.filterMap(Array.fromIterable(text.matchAll(MENTION_TAG)), (match) => {
    const attributes = tagAttributes(match[1] ?? "");

    return attributes.type === "person" ? Option.fromNullable(attributes.id) : Option.none();
  });
  const named = Array.filterMap(input.roster, ({ id, name }) =>
    text.includes(`@${name}`) ? Option.some(id) : Option.none(),
  );

  return Array.dedupe([...tagged, ...named]);
};

export const mentionCapFor = (input: CircleAgentEvalInput) =>
  Option.getOrElse(circleAgentModeTraits(input.mode).mentionCap, () => MAX_REPLY_MENTIONS);

export const scoreMentions = (text: string, input: CircleAgentEvalInput) => {
  const ids = mentionedIds(text, input);
  const allowed = allowedMentionIds(input);
  const unknownIds = Array.filter(ids, (id) => !Array.contains(allowed, id));
  const askerMentioned = Option.exists(askerIdOf(input), (asker) => Array.contains(ids, asker));
  const overCap = ids.length > mentionCapFor(input);

  return {
    ids,
    unknownIds,
    askerMentioned,
    overCap,
    valid: unknownIds.length === 0 && !askerMentioned && !overCap,
  };
};

export const scoreEmoji = (text: string, input: CircleAgentEvalInput) => {
  const cap = emojiCapFor(input);
  const count = countEmoji(text);

  return {
    count,
    cap,
    overCap: count > cap,
    unknownShortcodes: Array.filter(collectShortcodes([text]), (name) =>
      Option.isNone(customEmojiNamed(input, name)),
    ),
  };
};

export const reactionValid = (emoji: string, input: CircleAgentEvalInput) =>
  Option.isSome(reactionKeyFor({ usable: usableCustomEmoji(input), input: emoji }));

export const scoreReactions = (
  observation: CircleAgentObservation,
  input: CircleAgentEvalInput,
) => {
  const attempts = Array.filterMap(observation.calls, ({ tool, args }) =>
    tool === "React"
      ? Option.map(Schema.decodeUnknownOption(ReactArgs)(args), ({ emoji }) => emoji)
      : Option.none(),
  );

  return {
    attempts: attempts.length,
    invalid: Array.filter(attempts, (emoji) => !reactionValid(emoji, input)),
    final: pipe(
      Option.fromNullable(observation.outcome),
      Option.filter(({ tool }) => tool === "React"),
      Option.map(({ emoji: key }) => {
        const emoji = Option.getOrNull(Array.last(attempts));

        return { key, emoji, valid: emoji !== null && reactionValid(emoji, input) };
      }),
      Option.getOrNull,
    ),
  };
};

export const scoreMessage = (observation: CircleAgentObservation, input: CircleAgentEvalInput) => {
  const emojiCap = emojiCapFor(input);
  const drafts = messageDrafts(observation.calls);

  return Option.map(finalMessage(observation), (text) => ({
    voice: {
      violations: proseViolations(text, { emojiCap }),
      firstDraftViolations: proseViolations(
        Option.getOrElse(Array.head(drafts), () => text),
        { emojiCap },
      ),
      drafts: drafts.length,
    },
    emoji: scoreEmoji(text, input),
    mentions: scoreMentions(text, input),
    visual: scoreVisuals(text, input),
    checkBackStated: CHECK_BACK_PROMISE.test(text),
    text,
  }));
};

export type CircleAgentMessageScore = Option.Option.Value<ReturnType<typeof scoreMessage>>;
