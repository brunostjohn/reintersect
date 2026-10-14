import type { ConversationCard, People, StatusSet } from "@reintersect/chat-structuring/contract";
import {
  cardText,
  STATUS_LABEL_MAX_LENGTH,
  StatusPhaseSchema,
} from "@reintersect/chat-structuring/contract";
import { Array, Schema } from "effect";
import { instructedPromptParts, joinPromptParts } from "#circleChat/prompts/cache";

export const STRUCTURING_STATUS_PROPOSAL_PROMPT_VERSION = "2026-10-10.1";

export const STATUS_PROPOSAL_PROMPT_NAME = "circle_chat_status_proposal";

export const PROPOSAL_MIN_EXAMPLES = 3;

export const ProposalAnswerSchema = Schema.Struct({
  proposals: Schema.Array(
    Schema.Struct({
      label: Schema.String.annotations({
        description: `The status name, at most ${STATUS_LABEL_MAX_LENGTH} characters, sentence case`,
      }),
      phase: StatusPhaseSchema.annotations({
        description: "The loop phase this status refines",
      }),
      examples: Schema.Array(
        Schema.String.annotations({ description: "A conversation alias such as C3" }),
      ).annotations({
        description: `At least ${PROPOSAL_MIN_EXAMPLES} listed conversations that are in this status now`,
      }),
    }),
  ).annotations({ description: "The suggested statuses; empty when no stage recurs" }),
});

export type ProposalAnswer = typeof ProposalAnswerSchema.Type;

export interface ProposalPromptOptions {
  readonly cards: ReadonlyArray<readonly [string, ConversationCard]>;
  readonly people: People;
  readonly statusSet: StatusSet;
  readonly takenLabels: ReadonlyArray<string>;
  readonly slots: number;
  readonly at: string;
}

export const statusProposalPromptParts = ({
  cards,
  people,
  statusSet,
  takenLabels,
  slots,
  at,
}: ProposalPromptOptions) =>
  instructedPromptParts({
    instructions: [
      `You read a team's recent conversations and suggest at most ${slots} statuses the team could use on its board, beyond the loop every circle already has.`,
      "Each status names a stage these conversations really go through, such as In review or Needs design, and refines exactly one loop phase: discussing, waiting, agreed, decided, doing, done or quiet.",
      `Only suggest a status when at least ${PROPOSAL_MIN_EXAMPLES} of the listed conversations are in that stage now, and list their aliases in examples.`,
      `Labels are at most ${STATUS_LABEL_MAX_LENGTH} characters, sentence case, with no trailing period, no quotes and no dashes.`,
      `Never reuse one of these labels: ${Array.join(takenLabels, ", ")}.`,
      "Return no proposals when no stage recurs.",
    ],
    body: [
      "Conversations:",
      ...Array.map(cards, ([alias, card]) =>
        cardText({ card, label: alias, at, people, statuses: statusSet }),
      ),
    ],
  });

export const statusProposalPrompt = (options: ProposalPromptOptions) =>
  joinPromptParts(statusProposalPromptParts(options));
