import type {
  CallSummaryItem,
  CallSummaryItemRef,
  CallSummaryNextStep,
  CallSummaryQuestion,
  CallSummarySpineSection,
  CallSummarySpineSectionKind,
} from "@reintersect/calls";
import type { AgentCallPerson, AgentCallSummary } from "./types";
import { callSummaryItemText, callSummarySpine } from "@reintersect/calls";
import { Array, HashMap, HashSet, Match, Option, pipe } from "effect";
import { citeText, heading, personLabel } from "./format";

type People = HashMap.HashMap<string, AgentCallPerson>;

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

const nameOf = (people: People, handle: string | null) =>
  pipe(
    Option.fromNullable(handle),
    Option.flatMap((known) => HashMap.get(people, known)),
    Option.map(personLabel),
  );

const speakerPrefix = (people: People, handle: string | null) =>
  Option.match(nameOf(people, handle), { onNone: () => "", onSome: (name) => `${name}: ` });

const answerText = (people: People, answer: CallSummaryQuestion["answer"]) =>
  Option.match(Option.fromNullable(answer), {
    onNone: () => "",
    onSome: ({ text, by }) =>
      Option.match(nameOf(people, by), {
        onNone: () => ` Answered: ${text}`,
        onSome: (name) => ` Answered by ${name}: ${text}`,
      }),
  });

const itemLine = (people: People, item: CallSummaryItem) =>
  `${Match.valueTags(item, {
    point: ({ text }) => text,
    agreement: ({ text }) => text,
    question: ({ text, askedBy, answer }) =>
      `${speakerPrefix(people, askedBy)}${text}${answerText(people, answer)}`,
    figure: (figure) => `${speakerPrefix(people, figure.statedBy)}${callSummaryItemText(figure)}`,
    claim: ({ text, statedBy }) => `${speakerPrefix(people, statedBy)}${text}`,
    concern: ({ text, raisedBy, addressed }) =>
      `${speakerPrefix(people, raisedBy)}${text}${addressed ? " (addressed)" : ""}`,
    idea: ({ text, by, backed }) =>
      `${speakerPrefix(people, by)}${text}${backed ? " (backed)" : ""}`,
    lesson: ({ text, tone }) => `${LESSON_TONES[tone]}: ${text}`,
    update: ({ text, owner, status }) =>
      `${speakerPrefix(people, owner)}${text} (${UPDATE_STATUSES[status]})`,
    quote: ({ text, by }) => `${speakerPrefix(people, by)}"${text}"`,
  })}${citeText(item.cites)}`;

const nextStepLine = (people: People, { owner, text, due, cites }: CallSummaryNextStep) => {
  const who = Option.getOrElse(nameOf(people, owner), () => "No owner");
  const when = due === null ? "" : `, due ${due}`;

  return `${who}: ${text}${when}${citeText(cites)}`;
};

const itemEntries = (section: CallSummarySpineSection): ReadonlyArray<CallSummaryItemRef> =>
  section.kind === "nextSteps" ? [] : section.entries;

const sectionLines = (people: People, section: CallSummarySpineSection) =>
  section.kind === "nextSteps"
    ? Array.map(section.entries, ({ nextStep }) => `- ${nextStepLine(people, nextStep)}`)
    : Array.map(itemEntries(section), ({ item }) => `- ${itemLine(people, item)}`);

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

const topicItemLines = (people: People, item: CallSummaryItem) => [
  `${TOPIC_ITEM_INDENT}- ${topicItemKind(item)}${itemLine(people, item)}`,
  ...(item._tag === "point"
    ? Array.map(item.details, (detail) => `${TOPIC_ITEM_INDENT.repeat(2)}- ${detail}`)
    : []),
];

const topicLines = (summary: AgentCallSummary, shown: HashSet.HashSet<string>) =>
  Array.flatMap(summary.topics, (topic, topicIndex) => [
    `- ${topic.title}`,
    ...Array.flatMap(topic.items, (item, itemIndex) =>
      HashSet.has(shown, targetKey(topicIndex, itemIndex))
        ? []
        : topicItemLines(summary.people, item),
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
        lines: sectionLines(summary.people, section),
      }),
    ),
    ...(full
      ? listSection({ level, title: "Topics", lines: topicLines(summary, spineKeys(spine)) })
      : []),
  ];
};
