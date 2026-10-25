import type {
  CallSummaryItem,
  CallSummaryItemRef,
  CallSummaryNextStep,
  CallSummaryQuestion,
  CallSummarySpineSection,
  CallSummarySpineSectionKind,
} from "@reintersect/calls";
import type { AgentCallSummary } from "./types";
import {
  CALL_SUMMARY_REINTERSECT_OWNER,
  callSummaryItemText,
  callSummarySpine,
  segmentCiteSeqs,
  summaryItemProbable,
} from "@reintersect/calls";
import { probablyNamed } from "@reintersect/effect/calls";
import { Array, HashMap, HashSet, Match, Option, pipe } from "effect";
import { citeText, heading, personLabel } from "./format";

const SPINE_TITLES: Record<CallSummarySpineSectionKind, string> = {
  nextSteps: "Next steps",
  agreed: "Agreed on the call (not a Decision)",
  openQuestions: "Open questions",
  ideas: "Ideas",
  lessons: "Lessons",
  blocked: "Blocked",
  quotes: "Quotes",
  concerns: "Concerns",
  offer: "Their offer",
  claims: "Claims worth checking",
};

const LESSON_TONES = { worked: "Worked", problem: "Problem", change: "Change" } as const;

const UPDATE_STATUSES = { done: "done", doing: "in progress", blocked: "blocked" } as const;

const TOPIC_ITEM_INDENT = "  ";

interface CitedHandle {
  readonly handle: string | null;
  readonly cites: ReadonlyArray<string>;
}

const nameOf = (summary: AgentCallSummary, { handle, cites }: CitedHandle) =>
  pipe(
    Option.fromNullable(handle),
    Option.flatMap((known) =>
      Option.map(HashMap.get(summary.people, known), (person) =>
        probablyNamed(
          personLabel(person),
          summaryItemProbable({
            handle: known,
            segmentSeqs: segmentCiteSeqs(cites),
            ...summary.voices,
          }),
        ),
      ),
    ),
  );

const speakerPrefix = (summary: AgentCallSummary, cited: CitedHandle) =>
  Option.match(nameOf(summary, cited), { onNone: () => "", onSome: (name) => `${name}: ` });

const answerText = (summary: AgentCallSummary, { answer, cites }: CallSummaryQuestion) =>
  Option.match(Option.fromNullable(answer), {
    onNone: () => "",
    onSome: ({ text, by }) =>
      Option.match(nameOf(summary, { handle: by, cites }), {
        onNone: () => ` Answered: ${text}`,
        onSome: (name) => ` Answered by ${name}: ${text}`,
      }),
  });

const itemLine = (summary: AgentCallSummary, item: CallSummaryItem) => {
  const prefix = (handle: string | null) => speakerPrefix(summary, { handle, cites: item.cites });

  return `${Match.valueTags(item, {
    point: ({ text }) => text,
    agreement: ({ text }) => text,
    question: (question) =>
      `${prefix(question.askedBy)}${question.text}${answerText(summary, question)}`,
    figure: (figure) => `${prefix(figure.statedBy)}${callSummaryItemText(figure)}`,
    claim: ({ text, statedBy }) => `${prefix(statedBy)}${text}`,
    concern: ({ text, raisedBy, addressed }) =>
      `${prefix(raisedBy)}${text}${addressed ? " (addressed)" : ""}`,
    idea: ({ text, by, backed }) => `${prefix(by)}${text}${backed ? " (backed)" : ""}`,
    lesson: ({ text, tone }) => `${LESSON_TONES[tone]}: ${text}`,
    update: ({ text, owner, status }) => `${prefix(owner)}${text} (${UPDATE_STATUSES[status]})`,
    quote: ({ text, by }) => `${prefix(by)}"${text}"`,
  })}${citeText(item.cites)}`;
};

const nextStepLine = (
  summary: AgentCallSummary,
  { owner, text, due, cites }: CallSummaryNextStep,
) => {
  const who = Option.getOrElse(
    owner === CALL_SUMMARY_REINTERSECT_OWNER
      ? Option.some("Reintersect (you)")
      : nameOf(summary, { handle: owner, cites }),
    () => "No owner",
  );
  const when = due === null ? "" : `, due ${due}`;

  return `${who}: ${text}${when}${citeText(cites)}`;
};

const itemEntries = (section: CallSummarySpineSection): ReadonlyArray<CallSummaryItemRef> =>
  section.kind === "nextSteps" ? [] : section.entries;

const sectionLines = (summary: AgentCallSummary, section: CallSummarySpineSection) =>
  section.kind === "nextSteps"
    ? Array.map(section.entries, ({ nextStep }) => `- ${nextStepLine(summary, nextStep)}`)
    : Array.map(itemEntries(section), ({ item }) => `- ${itemLine(summary, item)}`);

const targetKey = (topic: number, item: number) => `${topic}:${item}`;

const spineKeys = (spine: ReadonlyArray<CallSummarySpineSection>) =>
  HashSet.fromIterable(
    Array.flatMap(spine, (section) =>
      Array.map(itemEntries(section), ({ target }) => targetKey(target.topic, target.item)),
    ),
  );

const topicItemKind = (item: CallSummaryItem) =>
  Match.value(item._tag).pipe(
    Match.when("point", () => ""),
    Match.when("agreement", () => "(agreed) "),
    Match.orElse((tag) => `(${tag}) `),
  );

const topicItemLines = (summary: AgentCallSummary, item: CallSummaryItem) => [
  `${TOPIC_ITEM_INDENT}- ${topicItemKind(item)}${itemLine(summary, item)}`,
  ...(item._tag === "point"
    ? Array.map(item.details, (detail) => `${TOPIC_ITEM_INDENT.repeat(2)}- ${detail}`)
    : []),
];

const topicLines = (summary: AgentCallSummary, shown: HashSet.HashSet<string>) =>
  Array.flatMap(summary.topics, (topic, topicIndex) => [
    `- ${topic.title}`,
    ...Array.flatMap(topic.items, (item, itemIndex) =>
      HashSet.has(shown, targetKey(topicIndex, itemIndex)) ? [] : topicItemLines(summary, item),
    ),
  ]);

interface ListSectionOptions {
  readonly level: number;
  readonly title: string;
  readonly lines: ReadonlyArray<string>;
}

const listSection = ({ level, title, lines }: ListSectionOptions) =>
  Array.isNonEmptyReadonlyArray(lines) ? [`${heading(level, title)}\n${lines.join("\n")}`] : [];

const summaryLead = ({ headline, counterpart }: AgentCallSummary) =>
  Option.match(Option.fromNullable(counterpart), {
    onNone: () => `Summary: ${headline}`,
    onSome: ({ name }) => `Summary: ${headline}\nCounterpart: ${name}`,
  });

export interface CallSummaryBlocksOptions {
  readonly summary: AgentCallSummary;
  readonly full: boolean;
  readonly level: number;
}

export const callSummaryBlocks = ({ summary, full, level }: CallSummaryBlocksOptions) => {
  const spine = callSummarySpine(summary);

  return [
    summaryLead(summary),
    ...(full ? [`${summary.overview.text}${citeText(summary.overview.cites)}`] : []),
    ...Array.flatMap(spine, (section) =>
      listSection({
        level,
        title: SPINE_TITLES[section.kind],
        lines: sectionLines(summary, section),
      }),
    ),
    ...(full
      ? listSection({ level, title: "Topics", lines: topicLines(summary, spineKeys(spine)) })
      : []),
  ];
};
