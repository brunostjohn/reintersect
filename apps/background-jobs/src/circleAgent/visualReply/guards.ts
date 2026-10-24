import type { OutcomeRecorded } from "#circleAgent/outcomeToolkit";
import type { VisualReplyIssue } from "./types.ts";
import { Array, Effect, Option, pipe, Ref, String } from "effect";
import { blockTagNameOf, MAX_REPLY_BLOCKS, MAX_REPLY_CARDS, scanVisualTags } from "./tags.ts";

const PROSE_LEAD_MIN_WORDS = 2;

const NOT_PROSE: ReadonlyArray<RegExp> = [
  /```[\s\S]*?```/g,
  /^[ \t]*#{1,6}[ \t].*$/gm,
  /^[ \t]*\|.*$/gm,
  /^[ \t]*>.*$/gm,
  /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+.*$/gm,
];

const MENTION_TAG = /<Mention\b[^<>]*\/?>(?:<\/Mention>)?/gi;

const MARKDOWN_LINK = /\[([^\]]*)\]\([^)]*\)/g;

const ANY_TAG = /<[^<>]*>/g;

const LETTER = /\p{L}/u;

const VISUAL_REPLY_FEEDBACK: { readonly [Issue in VisualReplyIssue]: string } = {
  lead: "- Open with one or two sentences in your own voice before the first card, quote or block. A block supports what you say and never replaces it.",
  cards: `- Use at most ${MAX_REPLY_CARDS} cards in one message, and mention the rest as links in a sentence.`,
  blocks: `- Use at most ${MAX_REPLY_BLOCKS} blocks (Chart, Stats, Facts, Callout, Steps or Items) in one message, and fold the rest into a sentence or a table.`,
};

export const hasProseLead = (text: string) =>
  pipe(
    Array.reduce(NOT_PROSE, text, (remaining, pattern) => remaining.replace(pattern, " ")),
    String.replace(MENTION_TAG, " name "),
    String.replace(MARKDOWN_LINK, "$1"),
    String.replace(ANY_TAG, " "),
    String.split(/\s+/),
    Array.filter((word) => LETTER.test(word)),
    (words) => words.length >= PROSE_LEAD_MIN_WORDS,
  );

export const visualReplyIssues = (message: string) => {
  const tags = scanVisualTags(message);
  const cards = Array.filter(tags, ({ name }) => name === "Card").length;
  const blocks = Array.filter(tags, (tag) => Option.isSome(blockTagNameOf(tag))).length;
  const lead = Option.exists(
    Array.head(tags),
    ({ index }) => !hasProseLead(message.slice(0, index)),
  );

  return Array.filterMap(
    [
      ["lead", lead],
      ["cards", cards > MAX_REPLY_CARDS],
      ["blocks", blocks > MAX_REPLY_BLOCKS],
    ] as const,
    ([issue, found]) => (found ? Option.some<VisualReplyIssue>(issue) : Option.none()),
  );
};

export const visualReplyFeedback = (issues: ReadonlyArray<VisualReplyIssue>) =>
  `Nothing was posted yet. Rewrite the message with these fixes and call Reply again.\n${Array.join(
    Array.map(issues, (issue) => VISUAL_REPLY_FEEDBACK[issue]),
    "\n",
  )}`;

interface GuardedOutcome {
  readonly recorded: Option.Option<unknown>;
  readonly pending: Option.Option<unknown>;
  readonly slowCalls: ReadonlyArray<unknown>;
}

export interface GuardVisualReplyOptions<S extends GuardedOutcome> {
  readonly message: string;
  readonly state: Ref.Ref<S>;
  readonly pending: Option.Option.Value<S["pending"]>;
  readonly reply: Effect.Effect<OutcomeRecorded>;
}

export const guardVisualReply = <S extends GuardedOutcome>({
  message,
  state,
  pending,
  reply,
}: GuardVisualReplyOptions<S>) =>
  Effect.flatMap(
    Ref.modify(state, (current): readonly [Option.Option<string>, S] => {
      const issues = visualReplyIssues(message);
      const open =
        Option.isNone(current.recorded) &&
        Option.isNone(current.pending) &&
        current.slowCalls.length === 0;

      return Array.isNonEmptyReadonlyArray(issues) && open
        ? [Option.some(visualReplyFeedback(issues)), { ...current, pending: Option.some(pending) }]
        : [Option.none(), current];
    }),
    Option.match({
      onNone: () => reply,
      onSome: (feedback) => Effect.succeed<OutcomeRecorded>({ recorded: false, message: feedback }),
    }),
  );
