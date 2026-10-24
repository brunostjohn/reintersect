import type { StatusChange, WorkEvidence } from "@reintersect/chat-structuring/status";
import type { ConversationStatusCause } from "@reintersect/effect/schema/circleChat";
import type { InferredStatus } from "#circleChat/cards/inference";
import type { PhaseChangeProvenance } from "#circleChat/cards/status";
import type { InferredBy } from "#circleChat/cards/types";
import { RULES_VERSION } from "@reintersect/chat-structuring/rules";
import { Match, Option } from "effect";
import {
  STRUCTURING_SETTLED_PROMPT_VERSION,
  STRUCTURING_STATUS_PROMPT_VERSION,
} from "#circleChat/prompts/cards";

const INFERENCE_CAUSE: Readonly<Record<InferredBy, ConversationStatusCause>> = {
  rules: "rules",
  status: "model",
  settled: "model",
};

const workCause = ({ source, state }: WorkEvidence) =>
  Match.value(source).pipe(
    Match.when(
      "agentRun",
      (): ConversationStatusCause => (state === "started" ? "run_started" : "run_finished"),
    ),
    Match.when("pullRequest", (): ConversationStatusCause => "pull_request"),
    Match.when("linear", (): ConversationStatusCause => "linear"),
    Match.exhaustive,
  );

export interface StatusCauseOptions {
  readonly change: StatusChange;
  readonly inferenceCause: ConversationStatusCause;
}

export const statusCauseOf = ({ change, inferenceCause }: StatusCauseOptions) =>
  Match.value(change.cause).pipe(
    Match.tagsExhaustive({
      Opened: (): ConversationStatusCause => "rules",
      Message: (): ConversationStatusCause =>
        change.from === "quiet" || change.from === "done" ? "reopened" : "rules",
      Reaction: (): ConversationStatusCause => "rules",
      Handoff: (): ConversationStatusCause => "rules",
      Work: workCause,
      DecisionPublished: (): ConversationStatusCause => "decision_published",
      Inference: () => inferenceCause,
      Override: (): ConversationStatusCause => "person",
      Sweep: (): ConversationStatusCause =>
        change.from === "doing" ? "doing_expired" : "quiet_sweep",
    }),
  );

export interface RefreshCauseOptions {
  readonly change: StatusChange;
  readonly inferred: Option.Option<Pick<InferredStatus, "inferredBy" | "confidence">>;
  readonly requestKey: string;
  readonly statusPromptVersion?: string;
}

export const refreshCause = ({
  change,
  inferred,
  requestKey,
  statusPromptVersion = STRUCTURING_STATUS_PROMPT_VERSION,
}: RefreshCauseOptions) => {
  const inferredBy = Option.getOrElse(
    Option.map(inferred, (value) => value.inferredBy),
    (): InferredBy => "rules",
  );
  const cause = statusCauseOf({ change, inferenceCause: INFERENCE_CAUSE[inferredBy] });
  const fromInference = change.cause._tag === "Inference";
  const task = fromInference && inferredBy !== "rules" ? Option.some(inferredBy) : Option.none();

  return {
    cause,
    provenance: Option.some<PhaseChangeProvenance>({
      cardTaskRequestKey: Option.isSome(task) ? requestKey : null,
      cardTask: Option.getOrNull(task),
      confidence: fromInference
        ? Option.getOrNull(Option.map(inferred, ({ confidence }) => confidence))
        : null,
      promptVersion: Option.getOrNull(
        Option.map(task, (value) =>
          value === "settled" ? STRUCTURING_SETTLED_PROMPT_VERSION : statusPromptVersion,
        ),
      ),
      rulesVersion: RULES_VERSION,
    }),
  };
};
