import type { StoryWriteRefreshCause, StoryWriteRefreshCauseName } from "#stories/jobs/types";
import type { StoryPassContext } from "#stories/write/types";
import type { StoryPromptLabels } from "./renderEvidence.ts";
import { Array, DateTime, Option, Predicate, String } from "effect";
import { speakersRelabeledLines } from "#stories/voice/relabelPrompt";
import { renderFixedText } from "#stories/write/fixedText";
import { blockWordCount, isWriterProse, readerSetLead } from "#stories/write/simulate";
import { STORY_CHART_KIND, StoryPass } from "#stories/write/types";
import {
  growthAllowance,
  privateWordCount,
  STORY_GATED_NOW_MAX_SENTENCES,
  STORY_HISTORY_MAX_ENTRIES,
  STORY_MAX_WRITER_CHARTS,
  STORY_MAX_WRITER_WORDS,
  STORY_NOW_MAX_WORDS,
  STORY_PRIVATE_MAX_WRITER_WORDS,
} from "#stories/write/validate/budgets";
import {
  STORY_WRITER_INSTRUCTIONS,
  STORY_WRITER_NO_CHANGE_TOOL,
  STORY_WRITER_SUBMIT_TOOL,
  STORY_WRITER_TOOLS_SECTION,
} from "./instructions.ts";
import { gateLabel, personName, renderEvidence, STORY_PHASE_LABELS } from "./renderEvidence.ts";

export const STORY_WRITER_PROMPT_VERSION = "2026-10-26.2";

export const STORY_FIRST_PASS_LINE = "First audience pass: yes, so this update includes SetStatus.";

export const STORY_WRITER_REFRESH_REASONS = {
  citations:
    "a refresh after a cleanup removed citations that no longer hold. Check that Now and where it stands still rest on cited evidence, and rewrite what lost its support.",
  overBudget: `a refresh because Now is over its ${STORY_NOW_MAX_WORDS} word budget. Rewrite it within the budget.`,
  staleNow: `a refresh because Now hasn't changed in a while. Check it against the newest evidence and rewrite what's out of date. Call ${STORY_WRITER_NO_CHANGE_TOOL} only when Now still holds.`,
  audienceOutgrown:
    "a refresh because the story's audience changed, so some of what it was written from is no longer visible to its readers. Retitle it with a new emoji, rewrite Now, and set where it stands again with SetStatus, using only the blocks and evidence listed here.",
} satisfies Record<StoryWriteRefreshCauseName, string>;

export interface StoryWriterPromptOptions {
  readonly ctx: StoryPassContext;
  readonly since: Option.Option<DateTime.Utc>;
  readonly audienceLabel: string;
  readonly lastActivityAt: DateTime.Utc;
  readonly labels: StoryPromptLabels;
  readonly renderedBlocks: string;
  readonly renderedGuidance: string;
  readonly renderedEdits: string;
  readonly tools: boolean;
  readonly refreshCause?: StoryWriteRefreshCause;
}

const HEADER_DATE = { locale: "en-GB", day: "numeric", month: "short", year: "numeric" } as const;

const NOTHING_LISTED = "none";

const EMPTY_SECTION = "None.";

const headerDate = (at: DateTime.Utc) => DateTime.format(at, HEADER_DATE);

const orNone = (text: string) => {
  const trimmed = String.trim(text);

  return String.isEmpty(trimmed) ? EMPTY_SECTION : trimmed;
};

const listLine = (label: string, items: ReadonlyArray<string>) =>
  `${label}: ${Array.match(items, {
    onEmpty: () => NOTHING_LISTED,
    onNonEmpty: (listed) => Array.join(listed, ", "),
  })}`;

const titleLine = ({ title }: StoryPassContext) => {
  const named = Array.join([...Option.toArray(Option.fromNullable(title.emoji)), title.title], " ");

  return Option.match(title.lastHumanEditAt, {
    onNone: () => `Title: ${named}`,
    onSome: (editedAt) => `Title: ${named}, edited by a person on ${headerDate(editedAt)}`,
  });
};

const passLine = (ctx: StoryPassContext, labels: StoryPromptLabels) =>
  StoryPass.$match(ctx.pass, {
    Audience: () => "This pass: the audience pass, for everyone who can open the story.",
    Gate: ({ gate }) =>
      `This pass: a gate pass, for ${gateLabel(labels, gate)} only. Everything you add is private to them.`,
    Readers: ({ gates }) =>
      Array.match(Array.drop(gates, 1), {
        onEmpty: () =>
          `This pass: a gate pass, for ${gateLabel(labels, readerSetLead(gates))} only. Everything you add is private to them.`,
        onNonEmpty: () =>
          `This pass: a gate pass, for ${gateLabel(labels, readerSetLead(gates))} only, covering ${gates.length} private places: ${Array.join(
            Array.map(gates, (gate) => gateLabel(labels, gate)),
            "; ",
          )}. Everything you add is private to them.`,
      }),
  });

const firstPassLines = (ctx: StoryPassContext, since: Option.Option<DateTime.Utc>) =>
  StoryPass.$is("Audience")(ctx.pass) && Option.isNone(since) ? [STORY_FIRST_PASS_LINE] : [];

const phaseLine = ({ status }: StoryPassContext) => {
  const setBy = status.phaseSource === "person" ? "a person" : "Reintersect";

  return `Phase: ${STORY_PHASE_LABELS[status.phase]}, set by ${setBy} on ${headerDate(status.phaseChangedAt)}`;
};

const lengthLines = (ctx: StoryPassContext) => {
  const writer = Array.filter(ctx.blocks, isWriterProse);
  const [shared, gated] = Array.partition(
    Array.filter(writer, ({ region }) => region === "now"),
    ({ gate }) => gate !== null,
  );
  const nowWords = Array.reduce(shared, 0, (total, block) => total + blockWordCount(block));
  const gatedSentences = Array.reduce(gated, 0, (total, { sentences }) => total + sentences.length);
  const entries = Array.filter(writer, ({ region }) => region === "history").length;
  const charts = Array.filter(
    ctx.blocks,
    ({ kind, owner }) => kind === STORY_CHART_KIND && owner === "writer",
  ).length;
  const { words, allowed } = growthAllowance(ctx);
  const room = allowed > 0 ? `this update can add up to ${allowed}` : "this update can't add words";

  return [
    `Now: ${nowWords} of ${STORY_NOW_MAX_WORDS} words, ${gatedSentences} of ${STORY_GATED_NOW_MAX_SENTENCES} private sentences`,
    `History: ${entries} of ${STORY_HISTORY_MAX_ENTRIES} entries`,
    `Charts: ${charts} of ${STORY_MAX_WRITER_CHARTS}`,
    `Your words: ${words} of ${STORY_MAX_WRITER_WORDS}, so ${room}`,
    ...(StoryPass.$is("Audience")(ctx.pass)
      ? []
      : [
          `Private words for this pass's people: ${privateWordCount(ctx.pass, ctx.blocks)} of ${STORY_PRIVATE_MAX_WRITER_WORDS}`,
        ]),
  ];
};

const refreshLines = (ctx: StoryPassContext, refreshCause: StoryWriteRefreshCause | undefined) =>
  Option.match(Option.fromNullable(refreshCause), {
    onNone: () => Array.empty<string>(),
    onSome: (cause) =>
      Predicate.isString(cause)
        ? [`Why this run: ${STORY_WRITER_REFRESH_REASONS[cause]}`]
        : speakersRelabeledLines(cause, ctx),
  });

const fixedTextSection = (ctx: StoryPassContext) =>
  Option.match(Option.liftPredicate(renderFixedText(ctx), String.isNonEmpty), {
    onNone: () => Array.empty<string>(),
    onSome: (rendered) => ["", "<fixed_text>", rendered, "</fixed_text>"],
  });

export const storyWriterPrompt = ({
  ctx,
  since,
  audienceLabel,
  lastActivityAt,
  labels,
  renderedBlocks,
  renderedGuidance,
  renderedEdits,
  tools,
  refreshCause,
}: StoryWriterPromptOptions) => ({
  instructions: tools
    ? Array.join([STORY_WRITER_INSTRUCTIONS, STORY_WRITER_TOOLS_SECTION], "\n\n")
    : STORY_WRITER_INSTRUCTIONS,
  user: Array.join(
    [
      "<story>",
      titleLine(ctx),
      `Audience: ${audienceLabel}`,
      passLine(ctx, labels),
      ...firstPassLines(ctx, since),
      phaseLine(ctx),
      `Started: ${headerDate(ctx.storyStartedAt)}`,
      `Last activity: ${headerDate(lastActivityAt)}`,
      `Today: ${headerDate(ctx.now)}`,
      listLine(
        "Waiting-on candidates",
        Array.map(
          Array.fromIterable(ctx.waitingOnCandidates),
          (memberId) => `${personName(labels, memberId)} (${memberId})`,
        ),
      ),
      listLine(
        "Phases of its sources",
        Array.map(Array.dedupe(ctx.sourcePhases), (phase) => STORY_PHASE_LABELS[phase]),
      ),
      ...lengthLines(ctx),
      ...refreshLines(ctx, refreshCause),
      "</story>",
      "",
      "<blocks>",
      orNone(renderedBlocks),
      "</blocks>",
      ...fixedTextSection(ctx),
      "",
      "<evidence>",
      renderEvidence({ evidence: ctx.evidence, covered: ctx.covered, labels }),
      "</evidence>",
      "",
      "## How people want this story written",
      "<story_guidance>",
      orNone(renderedGuidance),
      "</story_guidance>",
      "",
      "## Recent edits by people",
      "<recent_edits>",
      orNone(renderedEdits),
      "</recent_edits>",
      "",
      `Task: write this pass's update from the new evidence and call ${STORY_WRITER_SUBMIT_TOOL}, or call ${STORY_WRITER_NO_CHANGE_TOOL} when nothing needs to change.`,
    ],
    "\n",
  ),
});
