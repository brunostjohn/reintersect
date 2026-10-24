import type { StatusChange, StatusEvidence } from "@reintersect/chat-structuring/status";
import type { CardState } from "#circleChat/cards/types";
import type { ConversationStatusEvent } from "#circleChat/status/schema";
import { applyStatusEvidence } from "@reintersect/chat-structuring/status";
import { Clock, Effect, Either, Match, Option } from "effect";
import { captureCardOutcomes } from "#circleChat/cards/analytics";
import { applyCardChanges } from "#circleChat/cards/apply";
import { loadCardState } from "#circleChat/cards/load";
import { statusCauseOf } from "#circleChat/cards/provenance";
import { machinePhaseChange, statusStateOf, whyText } from "#circleChat/cards/status";
import { structuringSettings } from "#circleChat/config";
import { openCircle } from "#circleChat/place/circle";
import { finishedRunStatus, pullRequestWorkId, runWorkId } from "#circleChat/status/runs";

const WORK_STATE = {
  open: "started",
  merged: "succeeded",
  closed: "failed",
  in_progress: "started",
  done: "succeeded",
  canceled: "failed",
} as const;

export const statusEvidenceOf = (event: ConversationStatusEvent, atMs: number): StatusEvidence =>
  Match.value(event).pipe(
    Match.tagsExhaustive({
      Run: ({ runId, state }): StatusEvidence => ({
        _tag: "Work",
        atMs,
        workId: runWorkId(runId),
        source: "agentRun",
        state,
      }),
      PullRequest: ({ reference, state }): StatusEvidence => ({
        _tag: "Work",
        atMs,
        workId: pullRequestWorkId(reference),
        source: "pullRequest",
        state: WORK_STATE[state],
      }),
      Linear: ({ reference, state }): StatusEvidence => ({
        _tag: "Work",
        atMs,
        workId: `linear:${reference}`,
        source: "linear",
        state: WORK_STATE[state],
      }),
      DecisionPublished: ({ decisionId }): StatusEvidence => ({
        _tag: "DecisionPublished",
        atMs,
        decisionId,
      }),
      CallAgreedItem: (): StatusEvidence => ({
        _tag: "Inference",
        atMs,
        evidenceAtMs: atMs,
        source: "call",
        phase: "agreed",
        waitingOn: [],
        waitingOnRoom: false,
        evidenceMessageIds: [],
        confidence: 1,
      }),
    }),
  );

const succeededRunId = (event: ConversationStatusEvent) =>
  event._tag === "Run" && event.state === "succeeded"
    ? Option.some(event.runId)
    : Option.none<string>();

interface EventStatusStateOptions {
  readonly card: CardState;
  readonly postId: string;
  readonly event: ConversationStatusEvent;
}

const eventStatusState = Effect.fn("circleChat.status.eventState")(function* ({
  card,
  postId,
  event,
}: EventStatusStateOptions) {
  const runId = Option.filter(succeededRunId(event), () => card.phase === "doing");

  if (Option.isNone(runId)) return statusStateOf(card);

  return yield* finishedRunStatus({ card, postId, runId: runId.value });
});

export interface ApplyStatusEventOptions {
  readonly teamId: string;
  readonly postId: string;
  readonly requestKey: string;
  readonly event: ConversationStatusEvent;
  readonly atMs: number;
}

export const applyStatusEvent = Effect.fn("circleChat.status.applyEvent")(function* ({
  teamId,
  postId,
  requestKey,
  event,
  atMs,
}: ApplyStatusEventOptions) {
  const settings = yield* structuringSettings;

  if (settings.visibility === "shadow") return { applied: false };

  const opened = yield* openCircle(teamId);

  if (Either.isLeft(opened)) return { applied: false };

  const state = yield* loadCardState({ teamId, postId });
  const machineState = yield* Effect.transposeMapOption(state, (card) =>
    eventStatusState({ card, postId, event }),
  );
  const evidence = statusEvidenceOf(event, atMs);
  const renewedAgreement: StatusChange = {
    from: "agreed",
    to: "agreed",
    waitingOn: [],
    setBy: "machine",
    cause: evidence,
  };
  const change = Option.flatMap(machineState, (current) =>
    Option.orElse(applyStatusEvidence(current, evidence).change, () =>
      Option.liftPredicate(
        renewedAgreement,
        () =>
          event._tag === "CallAgreedItem" &&
          current.phase === "agreed" &&
          Option.exists(state, ({ agreedAtMs }) => (agreedAtMs ?? 0) < atMs),
      ),
    ),
  );

  if (Option.isNone(state) || Option.isNone(change)) return { applied: false };

  const agreed = event._tag === "CallAgreedItem" ? Option.some(event) : Option.none();
  const phaseChange = machinePhaseChange({
    postId,
    change: change.value,
    cause: statusCauseOf({ change: change.value, inferenceCause: "call_agreed" }),
    provenance: Option.none(),
    evidenceAtMs: atMs,
    circleStatusId: Option.none(),
    why: Option.flatMap(agreed, ({ statement }) => whyText(statement)),
    whyMessageId: Option.none(),
    evidenceMessageIds: [],
  });
  const applied = yield* applyCardChanges({
    circle: opened.right,
    requestKey,
    authors: [],
    cardUpdates: Option.toArray(
      Option.map(agreed, ({ statement }) => ({
        postId,
        revision: state.value.revision + 1,
        agreedStatement: statement.trim(),
        agreedMessageId: null,
        agreedEvidenceMessageIds: [],
      })),
    ),
    phaseChange: Option.some(phaseChange),
  });
  const writtenAtMs = yield* Clock.currentTimeMillis;

  yield* captureCardOutcomes({
    circle: opened.right,
    member: applied.ctx,
    postId,
    agreementSource: Option.isSome(agreed) ? "call" : "chat",
    statusChange: Option.liftPredicate(
      {
        from: change.value.from,
        to: change.value.to,
        cause: phaseChange.cause,
        changeId: phaseChange.changeId,
        waitingOnRoom: false,
        latencyMs: Option.some(Math.max(0, writtenAtMs - atMs)),
      },
      () => applied.phaseChanged,
    ),
    agreement: Option.filter(
      Option.map(agreed, ({ itemId }) => itemId),
      () => applied.phaseChanged,
    ),
    trigger: Option.none(),
    agreementLatencyMs: Option.none(),
  });

  return { applied: applied.phaseChanged };
});
