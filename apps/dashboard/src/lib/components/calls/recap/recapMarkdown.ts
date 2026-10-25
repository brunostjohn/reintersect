import type {
  CallDebriefTarget,
  CallSummary,
  CallSummaryItem,
  CallSummaryItemRef,
  CallSummaryNextStepRef,
  CallSummarySpineSection,
} from "@reintersect/calls";
import type {
  RecapActionItem,
  RecapCall,
  RecapPerson,
  RecapTranscript,
} from "@reintersect/recap-svelte";
import {
  callDebriefRef,
  callSummaryItemText,
  callSummarySpine,
  formatCallTimestamp,
  groupTranscriptSegments,
} from "@reintersect/calls";
import { m } from "@reintersect/copy/messages";
import { recapItemLabel } from "@reintersect/recap-svelte/itemLabel";
import {
  personNames,
  recapNextStep,
  recapNoteTopics,
  recapPeopleByHandle,
  recapStepGroups,
} from "@reintersect/recap-svelte/model";
import { recapSectionTitle } from "@reintersect/recap-svelte/sections";
import { formatRecapDue } from "@reintersect/recap-svelte/time";
import { Array, Option } from "effect";

interface RecapMarkdownOptions {
  call: RecapCall;
  transcript: RecapTranscript | undefined;
}

const section = (title: string, lines: readonly string[]) =>
  lines.length === 0 ? [] : [`## ${title}`, lines.join("\n")];

const suffix = (parts: readonly (string | null | undefined)[]) => {
  const present = Array.filterMap(parts, Option.fromNullable);

  return present.length === 0 ? "" : ` (${present.join(", ")})`;
};

const creditName = (name: string | null | undefined, probable: boolean) =>
  name === null || name === undefined || !probable ? name : m.calls_recap_voice_probably({ name });

const stepLine = ({ text, ownerName, due, probable }: RecapActionItem) =>
  `- [ ] ${text}${suffix([
    creditName(ownerName, probable),
    due === null ? null : m.calls_recap_markdown_due({ date: formatRecapDue(due, true) }),
  ])}`;

interface StepLinesOptions {
  call: RecapCall;
  summary: CallSummary;
  people: ReadonlyMap<string, RecapPerson>;
  entries: readonly CallSummaryNextStepRef[];
}

const stepLines = ({ call, summary, people, entries }: StepLinesOptions) => {
  const steps = Array.map(entries, (ref) => recapNextStep({ call, people, ref }));
  const { counterpart } = summary;

  if (counterpart === null) return Array.map(steps, stepLine);

  return Array.flatMap(recapStepGroups(steps), ({ side, steps: grouped }) => {
    const labels = { them: counterpart.name, us: m.calls_recap_next_steps_ours() };

    return [
      `### ${side === null ? m.calls_recap_unassigned() : labels[side]}`,
      ...Array.map(grouped, stepLine),
    ];
  });
};

interface ItemLinesOptions {
  item: CallSummaryItem;
  people: ReadonlyMap<string, RecapPerson>;
  labelled: boolean;
  probable: boolean;
}

const itemLines = ({ item, people, labelled, probable }: ItemLinesOptions) => {
  const nameOf = (handle: string | null) =>
    creditName(handle === null ? null : people.get(handle)?.name, probable);
  const label = labelled ? recapItemLabel(item) : null;
  const text = item._tag === "quote" ? `"${item.text}"` : callSummaryItemText(item);
  const by = item._tag === "quote" ? suffix([nameOf(item.by)]) : "";
  const details = item._tag === "point" ? item.details : [];
  const answer =
    item._tag === "question" && item.answer !== null
      ? [`${item.answer.text}${suffix([nameOf(item.answer.by)])}`]
      : [];

  return [
    `- ${label === null ? "" : `**${label}:** `}${text}${by}`,
    ...Array.map([...details, ...answer], (line) => `  - ${line}`),
  ];
};

const isProbable = (call: RecapCall, target: CallDebriefTarget) =>
  (call.probableRefs ?? []).includes(callDebriefRef(target));

interface SpineLinesOptions {
  call: RecapCall;
  summary: CallSummary;
  people: ReadonlyMap<string, RecapPerson>;
  spineSection: CallSummarySpineSection;
}

const spineLines = ({ call, summary, people, spineSection }: SpineLinesOptions) => {
  if (spineSection.kind === "nextSteps") {
    return stepLines({ call, summary, people, entries: spineSection.entries });
  }

  return Array.flatMap(spineSection.entries, ({ item, target }: CallSummaryItemRef) =>
    itemLines({
      item,
      people,
      labelled: item._tag === "lesson",
      probable: isProbable(call, target),
    }),
  );
};

const summaryBlocks = (call: RecapCall) => {
  const { summary } = call;

  if (summary === null) return [];

  const people = recapPeopleByHandle(call.people);
  const notes = Array.flatMap(recapNoteTopics(summary), ({ title, items }) => [
    `### ${title}`,
    ...Array.flatMap(items, ({ item, target }) =>
      itemLines({ item, people, labelled: true, probable: isProbable(call, target) }),
    ),
  ]);

  return [
    `## ${summary.headline}`,
    summary.overview.text,
    ...Array.flatMap(callSummarySpine(summary), (spineSection) =>
      section(
        recapSectionTitle(spineSection.kind, summary.counterpart),
        spineLines({ call, summary, people, spineSection }),
      ),
    ),
    ...section(m.calls_recap_section_notes(), notes),
  ];
};

const transcriptBlocks = (call: RecapCall, transcript: RecapTranscript | undefined) => {
  if (transcript === undefined) return [];

  const names = personNames(call.people);
  const turns = Array.map(
    groupTranscriptSegments(transcript.segments),
    (turn) =>
      `**${names.get(turn.participantId) ?? m.calls_recap_someone()}** (${formatCallTimestamp(turn.startMs)}): ${Array.map(turn.segments, ({ text }) => text).join(" ")}`,
  );
  const chat = Array.map(transcript.chat, ({ name, text }) => `**${name}**: ${text}`);

  return [
    ...section(m.calls_recap_transcript_label(), turns),
    ...section(m.calls_recap_chat_label(), chat),
  ];
};

export const recapMarkdown = ({ call, transcript }: RecapMarkdownOptions) =>
  [
    `# ${call.title}`,
    ...(call.subtitle === null ? [] : [call.subtitle]),
    ...summaryBlocks(call),
    ...transcriptBlocks(call, transcript),
  ].join("\n\n");
