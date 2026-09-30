import type { CallSummaryChunkWireGeneration } from "#schema/generation";
import type { CallSummaryInput, CallSummaryIssue, CallSummaryLiveItem } from "./types";
import { Array } from "effect";
import { labelChunkTopics, mergeChunkNextSteps } from "./chunks";
import {
  neutraliseSectionTags,
  renderCallSummaryContext,
  renderHeardLive,
  renderTranscriptTurns,
} from "./context";
import {
  CALL_FIELDS,
  CALL_RULES,
  DATA_RULES,
  HEARD_LIVE_RULES,
  ITEM_RULES,
  MERGE_RULES,
  MERGED_TOPIC_FIELDS,
  NEXT_STEP_RULES,
  NOTE_FIELDS,
  SET_OWNER_RULE,
  STRUCK_LIVE_RULES,
  SUMMARY_HEADER,
  TOPIC_RULES,
  TRANSCRIPT_RULES,
} from "./rules";
import { describeCallSummaryIssues } from "./validate";

interface ChunkPromptOptions {
  readonly input: CallSummaryInput;
  readonly transcript: readonly string[];
  readonly part: number;
  readonly parts: number;
}

interface ReducePromptOptions {
  readonly input: CallSummaryInput;
  readonly parts: readonly CallSummaryChunkWireGeneration[];
}

interface RepairPromptOptions {
  readonly previous: string;
  readonly issues: readonly CallSummaryIssue[];
}

const NOTE_RULES = [
  ...DATA_RULES,
  ...TRANSCRIPT_RULES,
  ...TOPIC_RULES,
  ...ITEM_RULES,
  ...NEXT_STEP_RULES,
];

const outputInstruction = (fields: readonly string[]) =>
  [
    "Return only one JSON object, with no prose around it, using exactly these fields:",
    ...fields,
  ].join("\n");

const section = (tag: string, body: string) => `<${tag}>\n${body}\n</${tag}>`;

const numbered = (rules: readonly string[]) =>
  ["Rules:", ...Array.map(rules, (rule, index) => `${index + 1}. ${rule}`)].join("\n");

const contextSections = (input: CallSummaryInput) => {
  const context = renderCallSummaryContext(input);

  return [
    section("call", context.call),
    section("participants", context.participants),
    section("chat", context.chat),
  ];
};

interface LiveSectionOptions {
  readonly tag: string;
  readonly rules: readonly string[];
  readonly items: readonly CallSummaryLiveItem[];
}

const liveSection = ({ tag, rules, items }: LiveSectionOptions) =>
  Array.match(items, {
    onEmpty: () => ({ sections: [], rules: [] }),
    onNonEmpty: (present) => ({
      sections: [section(tag, renderHeardLive(present))],
      rules,
    }),
  });

const heardLive = (input: CallSummaryInput) => {
  const heardRules = Array.some(input.liveItems, (item) => item.ownerSetOnCall)
    ? [...HEARD_LIVE_RULES, SET_OWNER_RULE]
    : HEARD_LIVE_RULES;
  const heard = liveSection({ tag: "heard_live", rules: heardRules, items: input.liveItems });
  const struck = liveSection({
    tag: "struck_live",
    rules: STRUCK_LIVE_RULES,
    items: input.struckLiveItems,
  });

  return {
    sections: [...heard.sections, ...struck.sections],
    rules: [...heard.rules, ...struck.rules],
  };
};

export const buildCallSummaryPrompt = (input: CallSummaryInput) => {
  const live = heardLive(input);

  return [
    SUMMARY_HEADER,
    ...contextSections(input),
    section("transcript", Array.flatten(renderTranscriptTurns(input)).join("\n")),
    ...live.sections,
    numbered([...NOTE_RULES, ...live.rules, ...CALL_RULES]),
    outputInstruction([...NOTE_FIELDS, ...CALL_FIELDS]),
  ].join("\n\n");
};

export const buildCallSummaryChunkPrompt = ({
  input,
  transcript,
  part,
  parts,
}: ChunkPromptOptions) => {
  const live = heardLive(input);

  return [
    SUMMARY_HEADER,
    ...contextSections(input),
    `The transcript is long, so it is summarised in ${parts} parts. This is part ${part}. Its first lines may repeat the end of the previous part. Report only items supported by this part.`,
    section("transcript", transcript.join("\n")),
    ...live.sections,
    numbered([...NOTE_RULES, ...live.rules]),
    outputInstruction(NOTE_FIELDS),
  ].join("\n\n");
};

export const buildCallSummaryReducePrompt = ({ input, parts }: ReducePromptOptions) =>
  [
    SUMMARY_HEADER,
    ...contextSections(input),
    section(
      "items",
      neutraliseSectionTags(
        JSON.stringify(
          { topics: labelChunkTopics(parts), nextSteps: mergeChunkNextSteps(parts) },
          null,
          2,
        ),
      ),
    ),
    numbered([...MERGE_RULES, ...CALL_RULES, ...DATA_RULES]),
    outputInstruction([...MERGED_TOPIC_FIELDS, ...CALL_FIELDS]),
  ].join("\n\n");

export const buildCallSummaryRepairPrompt = ({ previous, issues }: RepairPromptOptions) =>
  [
    "Your previous response failed validation:",
    describeCallSummaryIssues(issues),
    section("previous_response", previous),
    "Return the complete corrected JSON object with the same fields. Fix only the listed problems and keep everything else unchanged unless removing an item is the fix.",
  ].join("\n\n");
