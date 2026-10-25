import type { StatusChange, StatusEvidence } from "@reintersect/chat-structuring/status";
import type { CardState } from "#circleChat/cards/types";
import type { ConversationStatusEvent } from "#circleChat/status/schema";
import { applyStatusEvidence } from "@reintersect/chat-structuring/status";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Either, Match, Option } from "effect";
import { captureCardOutcomes } from "#circleChat/cards/analytics";
import { applyCardChanges } from "#circleChat/cards/apply";
import {
  externalWaitWhy,
  holdForExternalWaits,
  loadOpenExternalWaits,
} from "#circleChat/cards/externalWaits";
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

const agreedEvidence = (atMs: number): StatusEvidence => ({
  _tag: "Inference",
  atMs,
  evidenceAtMs: atMs,
  source: "call",
  phase: "agreed",
  waitingOn: [],
  waitingOnRoom: false,
  evidenceMessageIds: [],
  confidence: 1,
});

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
      CallAgreedItem: () => agreedEvidence(atMs),
      MemoAgreedItem: () => agreedEvidence(atMs),
      ExternalWaits: (): StatusEvidence => ({
        _tag: "Inference",
        atMs,
        evidenceAtMs: atMs,
        source: "chat",
        phase: "waiting",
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

interface AgreedItem {
  readonly itemId: string;
  readonly statement: string;
  readonly cause: "call_agreed" | "memo_agreed";
  readonly source: "call" | "memo";
}

const agreedItemOf = (event: ConversationStatusEvent) =>
  Match.value(event).pipe(
    Match.tag("CallAgreedItem", ({ itemId, statement }) =>
      Option.some<AgreedItem>({ itemId, statement, cause: "call_agreed", source: "call" }),
    ),
    Match.tag("MemoAgreedItem", ({ itemId, statement }) =>
      Option.some<AgreedItem>({ itemId, statement, cause: "memo_agreed", source: "memo" }),
    ),
    Match.orElse(() => Option.none<AgreedItem>()),
  );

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
  const db = yield* PrismaService;
  const settings = yield* structuringSettings;

  if (settings.visibility === "shadow") return { applied: false };

  const opened = yield* openCircle(teamId);

  if (Either.isLeft(opened)) return { applied: false };

  const loaded = yield* loadCardState({ teamId, postId });

  if (Option.isNone(loaded)) return { applied: false };

  const state = loaded.value;
  const machineState = yield* eventStatusState({ card: state, postId, event });
  const waits = yield* loadOpenExternalWaits(postId);
  const card = yield* db.conversationCard.findUnique({
    where: { id: postId },
    select: { agreedStatement: true },
  });
  const evidence = statusEvidenceOf(event, atMs);
  const item = agreedItemOf(event);
  const renewedAgreement: StatusChange = {
    from: "agreed",
    to: "agreed",
    waitingOn: [],
    setBy: "machine",
    cause: evidence,
  };
  const base = Option.orElse(applyStatusEvidence(machineState, evidence).change, () =>
    Option.liftPredicate(
      renewedAgreement,
      () =>
        Option.isSome(item) && machineState.phase === "agreed" && (state.agreedAtMs ?? 0) < atMs,
    ),
  );
  const held = holdForExternalWaits({
    change: base,
    state,
    waits,
    agreed: Option.exists(
      Option.fromNullable(card),
      ({ agreedStatement }) => agreedStatement !== null,
    ),
    nowMs: atMs,
  });
  const agreed = Option.filter(item, () => Option.isSome(base));

  if (Option.isNone(held.change) && Option.isNone(agreed)) return { applied: false };

  const phaseChange = Option.map(held.change, (change) =>
    machinePhaseChange({
      postId,
      change,
      cause: statusCauseOf({
        change,
        inferenceCause: Option.match(
          Option.filter(agreed, () => !held.external),
          {
            onNone: () =>
              event._tag === "ExternalWaits" || held.external ? "rules" : "call_agreed",
            onSome: ({ cause }) => cause,
          },
        ),
      }),
      provenance: Option.none(),
      evidenceAtMs: atMs,
      circleStatusId: Option.none(),
      why: held.external
        ? externalWaitWhy(waits)
        : Option.flatMap(agreed, ({ statement }) => whyText(statement)),
      whyMessageId: Option.none(),
      evidenceMessageIds: [],
      external: held.external,
    }),
  );
  const applied = yield* applyCardChanges({
    circle: opened.right,
    requestKey,
    authors: [],
    cardUpdates: Option.toArray(
      Option.map(agreed, ({ statement }) => ({
        postId,
        revision: state.revision + 1,
        agreedStatement: statement.trim(),
        agreedMessageId: null,
        agreedEvidenceMessageIds: [],
      })),
    ),
    phaseChange,
  });
  const writtenAtMs = yield* Clock.currentTimeMillis;

  yield* captureCardOutcomes({
    circle: opened.right,
    member: applied.ctx,
    postId,
    agreementSource: Option.match(agreed, {
      onNone: () => "chat" as const,
      onSome: ({ source }) => source,
    }),
    statusChange: Option.filter(
      Option.zipWith(held.change, phaseChange, (change, { cause, changeId }) => ({
        from: change.from,
        to: change.to,
        cause,
        changeId,
        waitingOnRoom: false,
        latencyMs: Option.some(Math.max(0, writtenAtMs - atMs)),
      })),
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
