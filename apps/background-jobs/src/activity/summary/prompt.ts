import type { ActivitySubjectKind } from "@reintersect/effect/schema";
import { Array, Option, Schema } from "effect";

export const ACTIVITY_SUMMARY_PROMPT_NAME = "activity-row-summary";

export const ACTIVITY_SUMMARY_PROMPT_VERSION = "2026-10-22.1";

export const ACTIVITY_SUMMARY_MODEL = "openai/gpt-6-luna";

export const ACTIVITY_SUMMARY_MAX_ITEMS = 30;

export const ACTIVITY_SUMMARY_MAX_WORDS = 40;

export const ActivitySummaryOutputSchema = Schema.Struct({
  summary: Schema.String.annotations({
    description: `One or two plain sentences, at most ${ACTIVITY_SUMMARY_MAX_WORDS} words, about what happened`,
  }),
});

export const boundActivitySummary = (summary: string) => {
  const plain = summary.replace(/\s*[\u2013\u2014]\s*/gu, ", ").trim();
  const words = plain.split(/\s+/u).filter((word) => word !== "");

  return Option.liftPredicate(
    plain,
    () => words.length > 0 && words.length <= ACTIVITY_SUMMARY_MAX_WORDS,
  );
};

export interface ActivitySummaryItem {
  readonly author: string;
  readonly text: string;
}

export interface ActivitySummaryInput {
  readonly subjectKind: ActivitySubjectKind;
  readonly title: string | null;
  readonly previousSummary: string | null;
  readonly items: ReadonlyArray<ActivitySummaryItem>;
}

const SUBJECT_NAMES: Readonly<Partial<Record<ActivitySubjectKind, string>>> = {
  conversation: "a conversation in a circle",
  dm: "a direct message thread",
  agentChat: "a chat with an AI agent",
};

export const activitySummaryPrompt = ({
  subjectKind,
  title,
  previousSummary,
  items,
}: ActivitySummaryInput) => `<context>
You write the one-line summary a person sees on a row in their Activity inbox in Reintersect.
The row is ${SUBJECT_NAMES[subjectKind] ?? "a thread"}${title === null ? "" : ` titled "${title}"`}.
The messages below are everything new since the person last opened it, oldest first.
</context>

<instructions>
- Say what happened since they last looked, so they can decide whether to open it now.
- Lead with anything that asks something of them: a question, a request, a decision, a deadline.
- Use first names. Never quote a message in full and never invent facts the messages don't state.
- One or two plain sentences, at most 40 words. No greeting, no lists, no markdown.
- When an earlier summary is given, it covers older messages the person has not read yet. Fold it in only where it still matters.
</instructions>
${previousSummary === null ? "" : `\n<earlier_summary>\n${previousSummary}\n</earlier_summary>\n`}
<messages>
${Array.map(items, ({ author, text }) => `<message author="${author}">\n${text}\n</message>`).join("\n")}
</messages>`;
