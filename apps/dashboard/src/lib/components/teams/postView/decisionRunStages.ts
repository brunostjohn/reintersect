import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import { m } from "@reintersect/copy/messages";
import { Match, Option } from "effect";

type DecisionRunStatus = NonNullable<QueryResultType<typeof queries.decisions.runById>>["status"];

export const decisionDraftStageLabel = Match.type<DecisionRunStatus>().pipe(
  Match.when(Match.is("queued", "gathering"), () =>
    Option.some(m.circles_decision_stage_gathering()),
  ),
  Match.when(Match.is("extracting"), () => Option.some(m.circles_decision_stage_extracting())),
  Match.when(Match.is("composing"), () => Option.some(m.circles_decision_stage_composing())),
  Match.when(Match.is("publishing"), () =>
    Option.some(m.circles_agent_decision_block_stage_publishing()),
  ),
  Match.when(Match.is("published", "insufficient", "failed", "superseded"), () =>
    Option.none<string>(),
  ),
  Match.exhaustive,
);

export const isDecisionDrafting = (status: DecisionRunStatus) =>
  Option.isSome(decisionDraftStageLabel(status));
