import type { ReferenceContextStatus } from "@reintersect/effect/schema";
import type { PriorDecision } from "#referenceContext/gates";
import type { ReferenceContextHost, ReferenceContextOutcome } from "#referenceContext/pipeline";
import { PrismaService } from "@reintersect/database";
import {
  ReferenceContextModelSkipSchema,
  ReferenceKindSchema,
  ReferenceProviderSlugSchema,
} from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { Cause, Clock, Data, Effect, Equal, Layer, Option, Schema } from "effect";
import { withAiPrivacyWhen } from "#ai/discordPrivacy";
import { refreshChatReferenceCards } from "#connect/chat/referenceRefresh";
import { REFERENCE_CONTEXT_POST_HOST_KEY } from "#exports/memorySync";
import { createJob } from "#lib/jobs/index";
import { REFERENCE_CONTEXT_PROMPTS } from "#referenceContext/contextualisePrompt";
import { ReferenceContextGeneration } from "#referenceContext/generate";
import { loadReferenceContext } from "#referenceContext/load";
import {
  decideReferenceContext,
  REFERENCE_PROVIDER_SLUGS,
  referenceContextSetting,
} from "#referenceContext/pipeline";
import { recordReferenceContextRun } from "#referenceContext/runs";

const WRITE_REFERENCE_CONTEXT_JOB = "write-reference-context";

const WRITE_REFERENCE_CONTEXT_CONCURRENCY = 4;

export class ReferenceContextGenerationFailedError extends Schema.TaggedError<ReferenceContextGenerationFailedError>()(
  "ReferenceContextGenerationFailedError",
  {
    failure: Schema.Literal("generation", "timeout"),
    kind: ReferenceKindSchema,
    memberId: Schema.String,
    organizationId: Schema.String,
    provider: ReferenceProviderSlugSchema,
    setting: Schema.Literal("conversation", "chat"),
    teamId: Schema.String,
    userId: Schema.String,
  },
) {}

const analyticsSubject = (
  host: Pick<ReferenceContextHost, "authorMemberId" | "authorUserId" | "organizationId" | "teamId">,
) => ({
  circleId: host.teamId,
  memberId: host.authorMemberId,
  orgId: host.organizationId,
  userId: host.authorUserId,
});

const unchangedByGate = (prior: PriorDecision | null, outcome: ReferenceContextOutcome) =>
  (prior?.status ?? "pending") === outcome.status && (prior?.reason ?? null) === outcome.reason;

const generationFailureOf = ({ decidedBy, reason, status }: ReferenceContextOutcome) =>
  Option.liftPredicate(
    reason,
    (failure): failure is "generation" | "timeout" =>
      decidedBy === "model" &&
      status === "failed" &&
      (failure === "generation" || failure === "timeout"),
  );

interface StoredLine {
  readonly line: string | null;
  readonly quote: string | null;
  readonly status: ReferenceContextStatus;
}

const shownLine = ({ line, quote, status }: StoredLine) =>
  Option.liftPredicate(Data.struct({ line, quote }), () => status === "ready");

interface SlackCardChangeOptions {
  readonly after: StoredLine;
  readonly before: StoredLine;
  readonly webPage: boolean;
}

const slackCardChanged = ({ after, before, webPage }: SlackCardChangeOptions) =>
  (webPage && before.status === "pending" && after.status !== "pending") ||
  !Equal.equals(shownLine(before), shownLine(after));

const WriteReferenceContextPayload = Schema.Struct({
  postId: Schema.NullOr(Schema.String),
  commentId: Schema.NullOr(Schema.String),
  externalRef: Schema.String,
});

type WriteReferenceContextPayloadType = typeof WriteReferenceContextPayload.Type;

const payloadHostWhere = ({ commentId, externalRef, postId }: WriteReferenceContextPayloadType) =>
  commentId === null
    ? { postId, hostKey: REFERENCE_CONTEXT_POST_HOST_KEY, externalRef }
    : { commentId, externalRef };

const WriteReferenceContextJob = createJob({
  id: WRITE_REFERENCE_CONTEXT_JOB,
  payload: WriteReferenceContextPayload,
  concurrency: WRITE_REFERENCE_CONTEXT_CONCURRENCY,
  run: Effect.fn("jobs.writeReferenceContext")(function* ({ commentId, externalRef, postId }) {
    const db = yield* PrismaService;
    const analytics = yield* AnalyticsService;

    const loaded = yield* loadReferenceContext({ commentId, externalRef, postId });

    if (Option.isNone(loaded)) return;

    const input = loaded.value;
    const { currentRevision, discordContent, host, prior, record, transcriptMessageIds, where } =
      input;
    const provider = REFERENCE_PROVIDER_SLUGS[record.provider];
    const setting = referenceContextSetting(host);

    const stored = yield* db.referenceContext.upsert({
      where,
      create: {
        organizationId: host.organizationId,
        postId: host.postId,
        commentId,
        hostKey: host.hostKey,
        provider: record.provider,
        externalRef,
      },
      update: {},
      select: { id: true, line: true, quote: true, status: true },
    });

    const outcome = yield* decideReferenceContext(input).pipe(withAiPrivacyWhen(discordContent));
    const attempts = prior?.recordRevision === currentRevision ? { increment: 1 } : 1;
    const commitWithSlackRefresh = <A, E, R>(write: Effect.Effect<A, E, R>, after: StoredLine) =>
      db.$transaction(
        write.pipe(
          Effect.zipRight(
            refreshChatReferenceCards({ commentId, postId: host.postId }).pipe(
              Effect.when(
                () =>
                  host.connected &&
                  slackCardChanged({ after, before: stored, webPage: record.provider === "Web" }),
              ),
            ),
          ),
        ),
      );

    yield* Effect.annotateCurrentSpan({
      "reference_context.decided_by": outcome.decidedBy,
      "reference_context.status": outcome.status,
      "reference_context.connected_circle": host.connected,
    });

    if (outcome.decidedBy === "gate") {
      yield* commitWithSlackRefresh(
        db.referenceContext.update({
          where,
          data: { status: outcome.status, reason: outcome.reason },
        }),
        { ...stored, status: outcome.status },
      ).pipe(Effect.unless(() => unchangedByGate(prior, outcome)));

      return;
    }

    const failure = generationFailureOf(outcome);
    const recordRun = recordReferenceContextRun({
      referenceContextId: stored.id,
      organizationId: host.organizationId,
      promptVersion: REFERENCE_CONTEXT_PROMPTS[setting].version,
      recordRevision: currentRevision,
      inputMessageIds: transcriptMessageIds,
      outcome,
    });

    if (Option.isSome(failure)) {
      yield* db.$transaction(
        db.referenceContext
          .update({
            where,
            data: {
              status: "failed",
              reason: failure.value,
              attempts,
              recordRevision: currentRevision,
            },
          })
          .pipe(Effect.zipLeft(recordRun)),
      );

      return yield* new ReferenceContextGenerationFailedError({
        failure: failure.value,
        kind: outcome.kind,
        memberId: host.authorMemberId,
        organizationId: host.organizationId,
        provider,
        setting,
        teamId: host.teamId,
        userId: host.authorUserId,
      });
    }

    const generatedAt = new Date(yield* Clock.currentTimeMillis);

    yield* commitWithSlackRefresh(
      db.referenceContext
        .update({
          where,
          data: {
            status: outcome.status,
            reason: outcome.reason,
            line: outcome.line,
            quote: outcome.quote,
            crossable: host.connected && outcome.line !== null,
            model: outcome.model,
            promptVersion: REFERENCE_CONTEXT_PROMPTS[setting].version,
            recordRevision: currentRevision,
            generatedAt,
            attempts,
          },
        })
        .pipe(Effect.zipLeft(recordRun)),
      { line: outcome.line, quote: outcome.quote, status: outcome.status },
    );

    const session = analytics.forSubject(analyticsSubject(host));

    yield* Effect.if(outcome.status === "failed", {
      onTrue: () =>
        session.capture("reference_context_failed", {
          provider,
          kind: outcome.kind,
          failure: "invariant",
          setting,
        }),
      onFalse: () =>
        session.capture("reference_context_written", {
          provider,
          kind: outcome.kind,
          decision: outcome.status === "ready" ? "write" : "skip",
          reason: Option.fromNullable(outcome.reason).pipe(
            Option.filter(Schema.is(ReferenceContextModelSkipSchema)),
            Option.getOrElse(() => "none" as const),
          ),
          latency_ms: outcome.latencyMs ?? 0,
          had_memory: outcome.memoryKey !== null,
          had_quote: outcome.quote !== null,
          setting,
        }),
    });
  }),
  onFinalFailure: Effect.fn("jobs.writeReferenceContext.onFinalFailure")(
    function* (payload, cause) {
      const db = yield* PrismaService;
      const analytics = yield* AnalyticsService;

      const failed = Option.filter(
        Cause.failureOption(cause),
        Schema.is(ReferenceContextGenerationFailedError),
      );

      if (Option.isNone(failed)) return;

      const { failure, kind, memberId, organizationId, provider, setting, teamId, userId } =
        failed.value;

      yield* db.referenceContext.updateMany({
        where: payloadHostWhere(payload),
        data: { status: "failed", reason: failure },
      });
      yield* analytics
        .forSubject(
          analyticsSubject({
            authorMemberId: memberId,
            authorUserId: userId,
            organizationId,
            teamId,
          }),
        )
        .capture("reference_context_failed", { provider, kind, failure, setting });
    },
  ),
});

export const WriteReferenceContext = {
  ...WriteReferenceContextJob,
  layer: WriteReferenceContextJob.layer.pipe(Layer.provide(ReferenceContextGeneration.Default)),
};
