import type {
  PreparedProposalInput,
  SlackCircleProposal,
} from "@reintersect/slack-export/proposal";
import type { SlackCircleProposalResult } from "#slackImport/types";
import {
  CIRCLE_PROPOSAL_PROMPT_VERSION,
  createCircleProposalPrompt,
  emptyProposal,
  SlackCircleProposalSchema,
} from "@reintersect/slack-export/proposal";
import { Array, Config, Effect } from "effect";
import { generateObject } from "#ai";
import { makeModelRetrySchedule, withModelRetry } from "#ai/modelResilience";
import {
  SLACK_CIRCLE_PROPOSAL_DEFAULT_MODEL,
  SLACK_CIRCLE_PROPOSAL_MAX_OUTPUT_TOKENS,
  SLACK_CIRCLE_PROPOSAL_TIMEOUT,
} from "#slackImport/constants";

const proposalModel = Config.string("AI_SLACK_CIRCLE_PROPOSAL_MODEL").pipe(
  Config.withDefault(SLACK_CIRCLE_PROPOSAL_DEFAULT_MODEL),
);

const withProposalRetry = withModelRetry({
  timeout: SLACK_CIRCLE_PROPOSAL_TIMEOUT,
  schedule: makeModelRetrySchedule({
    base: "2 seconds",
    delayCap: "15 seconds",
    totalBudget: "2 minutes",
  }),
});

interface ProposeCirclesOptions {
  readonly importId: string;
  readonly workspaceName: string;
  readonly input: PreparedProposalInput;
}

interface GeneratedCircleProposal extends SlackCircleProposalResult {
  readonly proposal: SlackCircleProposal;
}

export const proposeCircles = Effect.fn("slackImport.proposeCircles")(function* ({
  importId,
  workspaceName,
  input,
}: ProposeCirclesOptions) {
  const model = yield* Effect.orDie(proposalModel);

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.proposal.candidates": input.candidates.length,
    "slack_import.proposal.clusters": input.clusters.length,
    "slack_import.proposal.overflow": input.overflow.length,
  });

  if (!Array.isNonEmptyReadonlyArray(input.candidates)) {
    return {
      proposal: emptyProposal(),
      source: "empty",
      model: null,
      costUsd: null,
    } satisfies GeneratedCircleProposal;
  }

  return yield* generateObject({
    model,
    prompt: createCircleProposalPrompt({
      workspaceName,
      channels: input.candidates,
      clusters: input.clusters,
      foldHints: input.foldHints,
    }),
    schema: SlackCircleProposalSchema,
    reasoningEffort: "low",
    maxOutputTokens: SLACK_CIRCLE_PROPOSAL_MAX_OUTPUT_TOKENS,
    observability: {
      spanName: "slack_circle_proposal",
      prompt: { name: "slack_circle_proposal", version: CIRCLE_PROPOSAL_PROMPT_VERSION },
      properties: { import_id: importId },
    },
  }).pipe(
    withProposalRetry,
    Effect.map(
      ({ value, costUsd }): GeneratedCircleProposal => ({
        proposal: value,
        source: "model",
        model,
        costUsd,
      }),
    ),
  );
});
