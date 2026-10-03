import type { NormalizedProposalGroup } from "@reintersect/slack-export/proposal";
import type { ReasoningEffort } from "#ai";
import type { GroupingJudgeReport, JudgedCircle } from "#evals/slack/grouping/types";
import type { GeneratedWorkspace } from "#evals/slack/workspace/types";
import { Array, Effect, HashMap, Number, Option, Order, pipe, Record, Schema } from "effect";
import { generateObject } from "#ai";
import {
  isTransientModelFailure,
  makeModelRetrySchedule,
  withModelRetry,
} from "#ai/modelResilience";
import { countBy } from "#evals/slack/workspace/partition";

export const SLACK_GROUPING_JUDGE_MODEL = "openai/gpt-5.6-sol";

export const SLACK_GROUPING_JUDGE_REASONING: ReasoningEffort = "low";

export const SLACK_GROUPING_JUDGE_PROMPT_VERSION = "slack-grouping-names-v2";

export const SLACK_GROUPING_JUDGE_BATCH_SIZE = 15;

export const SLACK_GROUPING_JUDGE_SAMPLE_CHANNELS = 8;

const JUDGE_CONCURRENCY = 4;

const MALFORMED_OUTPUT_RETRIES = 1;

const NO_GOLD = "none";

const GOLD_MIX_LABELS = 4;

const JUDGE_INSTRUCTIONS = Array.join(
  [
    "You judge the names of proposed Slack circles. A circle gathers related Slack channels into one space for a team, department, office, project or interest.",
    'Each line below is one circle: its id, proposed name, emoji and description, how many channels it holds, a sample of those channels as "name: topic", and its gold mix. The gold mix lists the real groups its channels belong to with how many channels each, most common first, written kind:slug (team, dept, loc, social or proj); company means company wide and none means no real group. A circle that spans several related groups, such as several social interests or one department\'s teams, deserves a name that covers the whole mix.',
    "For every circle return:",
    "- recognisable, 1 to 5: 5 when a member of that group would instantly recognise the circle from its name, emoji and description; 4 when it is clear with a small flaw; 3 when it names the right area but vaguely; 2 when it is hard to tell what the circle is; 1 when it is wrong or misleading.",
    '- generic: true when the name is a placeholder or could fit many circles, such as "Team 3", "Misc" or "General Discussion" for a specific team.',
    "Answer exactly once for every id.",
  ],
  "\n",
);

const JudgeResponseSchema = Schema.Struct({
  verdicts: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      recognisable: Schema.Literal(1, 2, 3, 4, 5),
      generic: Schema.Boolean,
    }),
  ),
});

const withJudgeRetry = withModelRetry(
  makeModelRetrySchedule({ base: "1 second", delayCap: "15 seconds", totalBudget: "2 minutes" }),
);

type LabelCount = readonly [string, number];

const BY_COUNT_THEN_LABEL = Order.combine(
  Order.mapInput(Order.reverse(Order.number), ([, count]: LabelCount) => count),
  Order.mapInput(Order.string, ([label]: LabelCount) => label),
);

interface JudgeItem {
  readonly id: string;
  readonly circle: Omit<JudgedCircle, "verdict">;
  readonly sample: ReadonlyArray<string>;
}

const goldLabel = (workspace: GeneratedWorkspace, channelIds: ReadonlyArray<string>) =>
  pipe(
    Array.filterMap(channelIds, (id) =>
      Option.flatMapNullable(Record.get(workspace.gold, id), (channel) => channel.circle),
    ),
    countBy,
    Array.fromIterable,
    Array.sort(BY_COUNT_THEN_LABEL),
    Array.take(GOLD_MIX_LABELS),
    Array.map(([label, count]) => `${label} (${count})`),
    Option.liftPredicate(Array.isNonEmptyReadonlyArray),
    Option.match({ onNone: () => NO_GOLD, onSome: Array.join(", ") }),
  );

const judgeItems = (
  workspace: GeneratedWorkspace,
  groups: ReadonlyArray<NormalizedProposalGroup>,
) => {
  const channels = HashMap.fromIterable(
    Array.map(workspace.input.channels, (channel) => [channel.slackChannelId, channel] as const),
  );

  return pipe(
    Array.filter(groups, (group) => !group.isGeneral),
    Array.map(
      (group, index): JudgeItem => ({
        id: `c${index + 1}`,
        circle: {
          name: group.name,
          emoji: group.emoji,
          description: group.reason,
          gold: goldLabel(workspace, group.channelIds),
          channels: group.channelIds.length,
        },
        sample: pipe(
          Array.take(group.channelIds, SLACK_GROUPING_JUDGE_SAMPLE_CHANNELS),
          Array.filterMap((id) => HashMap.get(channels, id)),
          Array.map(({ name, topic }) => (topic === "" ? name : `${name}: ${topic}`)),
        ),
      }),
    ),
  );
};

const judgePrompt = (batch: ReadonlyArray<JudgeItem>) =>
  Array.join(
    [
      JUDGE_INSTRUCTIONS,
      "",
      ...Array.map(batch, ({ id, circle, sample }) =>
        JSON.stringify({
          id,
          name: circle.name,
          emoji: circle.emoji,
          description: circle.description,
          channels: circle.channels,
          sample,
          gold: circle.gold,
        }),
      ),
    ],
    "\n",
  );

const unjudged = (batch: ReadonlyArray<JudgeItem>) => ({
  circles: Array.map(batch, ({ circle }): JudgedCircle => ({ ...circle, verdict: null })),
  costUsd: Option.none<number>(),
});

const judgeBatch = Effect.fn("evals.slack.grouping.judgeBatch")(function* (
  batch: ReadonlyArray<JudgeItem>,
) {
  const response = yield* generateObject({
    model: SLACK_GROUPING_JUDGE_MODEL,
    prompt: judgePrompt(batch),
    schema: JudgeResponseSchema,
    reasoningEffort: SLACK_GROUPING_JUDGE_REASONING,
    observability: {
      spanName: "slack_grouping_name_judge",
      prompt: { name: "slack_grouping_name_judge", version: SLACK_GROUPING_JUDGE_PROMPT_VERSION },
    },
  }).pipe(
    Effect.retry({
      times: MALFORMED_OUTPUT_RETRIES,
      while: (error) => !isTransientModelFailure(error),
    }),
    withJudgeRetry,
  );
  const verdicts = HashMap.fromIterable(
    Array.map(
      Array.reverse(response.value.verdicts),
      ({ id, recognisable, generic }) => [id, { recognisable, generic }] as const,
    ),
  );

  return {
    circles: Array.map(
      batch,
      ({ id, circle }): JudgedCircle => ({
        ...circle,
        verdict: Option.getOrNull(HashMap.get(verdicts, id)),
      }),
    ),
    costUsd: Option.fromNullable(response.costUsd),
  };
});

export interface JudgeCircleNamesOptions {
  readonly workspace: GeneratedWorkspace;
  readonly groups: ReadonlyArray<NormalizedProposalGroup>;
}

export const judgeCircleNames = Effect.fn("evals.slack.grouping.judge")(function* ({
  workspace,
  groups,
}: JudgeCircleNamesOptions) {
  const batches = yield* Effect.forEach(
    Array.chunksOf(judgeItems(workspace, groups), SLACK_GROUPING_JUDGE_BATCH_SIZE),
    (batch) =>
      judgeBatch(batch).pipe(
        Effect.tapError((error) =>
          Effect.logWarning(
            "Slack grouping name judge batch failed, leaving its circles unjudged",
            {
              circles: batch.length,
              reason: error._tag,
            },
          ),
        ),
        Effect.orElseSucceed(() => unjudged(batch)),
      ),
    { concurrency: JUDGE_CONCURRENCY },
  );

  return {
    circles: Array.flatMap(batches, (batch) => batch.circles),
    costUsd: Number.sumAll(Array.getSomes(Array.map(batches, (batch) => batch.costUsd))),
  } satisfies GroupingJudgeReport;
});
