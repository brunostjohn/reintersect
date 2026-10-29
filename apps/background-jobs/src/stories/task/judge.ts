import type { ModelMessage } from "ai";
import type { StoryModelCallError } from "#stories/task/errors";
import type { StoryCall, StoryModelReply, StoryRouteOutcome } from "#stories/task/types";
import { Array, Match, Option } from "effect";
import { addCostUsd } from "#stories/model/cost";

export const MALFORMED_STORY_ANSWER = "The answer didn't match the requested JSON shape";

export const STORY_REPAIR_PROMPT_VERSION = "2026-10-24.1";

const repairInstruction = (problems: ReadonlyArray<string>) =>
  Array.join(
    [
      "Your previous answer had problems:",
      ...Array.map(problems, (problem) => `- ${problem}`),
      "Answer again with the complete JSON object and fix every problem.",
    ],
    "\n",
  );

interface RepairTurnOptions {
  readonly text: Option.Option<string>;
  readonly problems: ReadonlyArray<string>;
}

const repairTurn = ({ text, problems }: RepairTurnOptions) =>
  Array.append(
    Option.toArray(Option.map(text, (content): ModelMessage => ({ role: "assistant", content }))),
    { role: "user", content: repairInstruction(problems) } satisfies ModelMessage,
  );

export const failedOutcome = (error: StoryModelCallError) =>
  error.failure === "rejected" ? ("rejected" as const) : ("unavailable" as const);

export const judgeReply = <A>(
  reply: StoryModelReply<A>,
  problems: (value: A) => ReadonlyArray<string>,
) =>
  Match.valueTags(reply, {
    Answer: ({ value, output, text, costUsd }): StoryCall<A> => {
      const found = problems(value);

      return Array.isNonEmptyReadonlyArray(found)
        ? {
            _tag: "Unsolved",
            outcome: "problems",
            output: Option.some(output),
            problems: found,
            repair: repairTurn({ text: Option.some(text), problems: found }),
            costUsd,
          }
        : { _tag: "Solved", value, output, costUsd };
    },
    Malformed: ({ text, output, issues, costUsd }): StoryCall<A> => ({
      _tag: "Unsolved",
      outcome: "malformed",
      output,
      problems: [MALFORMED_STORY_ANSWER],
      repair: repairTurn({ text, problems: [issues] }),
      costUsd,
    }),
  });

interface RepairedOutcomeOptions<A> {
  readonly repaired: StoryCall<A>;
  readonly spent: Option.Option<number>;
  readonly model: string;
}

export const repairedOutcome = <A>({ repaired, spent, model }: RepairedOutcomeOptions<A>) =>
  Match.valueTags(repaired, {
    Solved: ({ value, costUsd }): StoryRouteOutcome<A> => ({
      _tag: "Solved",
      value,
      repaired: true,
      costUsd: addCostUsd(spent, costUsd),
      model,
    }),
    Unsolved: ({ costUsd }): StoryRouteOutcome<A> => ({
      _tag: "Failed",
      reason: "invalid",
      costUsd: addCostUsd(spent, costUsd),
      model,
    }),
    Failed: ({ error }): StoryRouteOutcome<A> => ({
      _tag: "Failed",
      reason: failedOutcome(error),
      costUsd: spent,
      model,
    }),
  });

export const callRecord = <A>(call: StoryCall<A>) =>
  Match.valueTags(call, {
    Solved: ({ output, costUsd }) => ({
      outcome: "accepted" as const,
      output: Option.some(output),
      problems: [],
      costUsd,
    }),
    Unsolved: ({ outcome, output, problems, costUsd }) => ({ outcome, output, problems, costUsd }),
    Failed: ({ error }) => ({
      outcome: failedOutcome(error),
      output: Option.none(),
      problems: [],
      costUsd: Option.none<number>(),
    }),
  });
