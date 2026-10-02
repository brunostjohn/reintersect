import type { HarnessStreamPart } from "./harnessStream";
import { HashSet, Match, Option, Schema, Stream } from "effect";
import {
  fitsQuestionCard,
  HARNESS_QUESTIONS_TOOL_NAME,
  HarnessQuestionsInput,
  harnessQuestionsText,
  harnessQuestionsToMultiChoice,
} from "./harnessQuestions";

type ToolCallPart = Extract<HarnessStreamPart, { type: "tool-call" }>;

type Presented = readonly [HashSet.HashSet<string>, ReadonlyArray<HarnessStreamPart>];

const MULTI_CHOICE_TOOL_NAME = "multiChoice";

const questionTextParts = (call: ToolCallPart, text: string): ReadonlyArray<HarnessStreamPart> => {
  const id = `${call.toolCallId}-question`;

  return [
    { type: "text-start", id },
    { type: "text-delta", id, text },
    { type: "text-end", id },
  ];
};

const presentQuestionCall = (call: ToolCallPart) =>
  Option.match(Schema.decodeUnknownOption(HarnessQuestionsInput)(call.input), {
    onNone: (): ReadonlyArray<HarnessStreamPart> => [call],
    onSome: (questions) =>
      fitsQuestionCard(questions)
        ? [
            {
              ...call,
              toolName: MULTI_CHOICE_TOOL_NAME,
              input: harnessQuestionsToMultiChoice(questions),
            },
          ]
        : questionTextParts(call, harnessQuestionsText(questions)),
  });

const presentPart = (questionCalls: HashSet.HashSet<string>, part: HarnessStreamPart): Presented =>
  Match.value(part).pipe(
    Match.when(
      { type: "tool-input-start", toolName: HARNESS_QUESTIONS_TOOL_NAME },
      (start): Presented => [HashSet.add(questionCalls, start.id), []],
    ),
    Match.when(
      { type: Match.is("tool-input-delta", "tool-input-end") },
      (input): Presented => [questionCalls, HashSet.has(questionCalls, input.id) ? [] : [input]],
    ),
    Match.when(
      { type: "tool-call", toolName: HARNESS_QUESTIONS_TOOL_NAME },
      (call): Presented => [
        HashSet.remove(questionCalls, call.toolCallId),
        presentQuestionCall(call),
      ],
    ),
    Match.when(
      { type: Match.is("tool-result", "tool-error"), toolName: HARNESS_QUESTIONS_TOOL_NAME },
      (): Presented => [questionCalls, []],
    ),
    Match.orElse((): Presented => [questionCalls, [part]]),
  );

export const presentHarnessQuestions = <E, R>(stream: Stream.Stream<HarnessStreamPart, E, R>) =>
  stream.pipe(Stream.mapAccum(HashSet.empty<string>(), presentPart), Stream.flattenIterables);
