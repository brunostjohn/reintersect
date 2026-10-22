import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { teamHead, teamHeadSelect } from "@reintersect/database/turnState";
import { decodeUlidTime, isUlid } from "@reintersect/database/ulid";
import {
  createProductionDecisionRenderContext,
  DecisionExtractionSchema,
  DecisionRenderContext,
  decodePreparedDecisionConversation,
  prepareDecisionComposition,
  renderValidatedDecisionDocument,
} from "@reintersect/decisions";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { Array, Clock, Effect, Option, Schema } from "effect";
import { withDiscordContentPrivacy } from "#ai/discordPrivacy";
import { enqueueDecisionEvents } from "#apps/events/decisions";
import { loadOrGenerateComposition } from "#decisions/compositionCheckpoint";
import { createDecisionResourcesInTransaction } from "#decisions/decisionResources";
import { decisionSummaryText } from "#decisions/decisionText";
import { gatheredUnderFirewall } from "#decisions/firewall";
import { captureDecisionRunEvent, withDecisionRunTraceContext } from "#decisions/observability";
import { deliverPublishedDecision, publishCurrentDecisionRun } from "#decisions/publication";
import {
  lockResolutionPostInTransaction,
  recordPostResolutionActivityInTransaction,
} from "#decisions/resolutionActivity";
import { failDecisionRun, loadActiveDecisionRun } from "#decisions/runState";
import { ComposePostDecisionDefinition } from "#jobDefinitions/composePostDecision";
import { implementJob } from "#lib/jobs/index";

export const ComposePostDecision = implementJob(ComposePostDecisionDefinition, {
  run: Effect.fn("ComposePostDecisionJob.run")(function* ({ decisionRunId }) {
    const db = yield* PrismaService;

    yield* Effect.annotateCurrentSpan({
      "decision.run_id": decisionRunId,
      "decision.stage": "compose",
    });

    const runOption = yield* loadActiveDecisionRun({ decisionRunId });

    if (Option.isNone(runOption)) return;

    const run = runOption.value;
    yield* Effect.annotateCurrentSpan({ "decision.post_id": run.postId });

    if (run.status === "publishing") {
      const decision = yield* db.teamMessageBoardPostDecision.findUniqueOrThrow({
        where: { sourceRunId: run.id },
        select: { id: true },
      });

      yield* Effect.annotateCurrentSpan({ "decision.id": decision.id });

      return yield* deliverPublishedDecision({
        decisionId: decision.id,
        decisionRunId: run.id,
        postId: run.postId,
        requestedByMemberId: run.requestedByMemberId,
      });
    }

    const extraction = yield* Schema.decodeUnknown(DecisionExtractionSchema)(
      run.privateData?.extraction,
    );
    if (extraction.outcome === "insufficient") return;

    const preparedConversation = yield* decodePreparedDecisionConversation(
      run.privateData?.conversation,
    );
    const preparedComposition = prepareDecisionComposition(extraction, preparedConversation);
    const compositionOption = yield* loadOrGenerateComposition(run, preparedComposition).pipe(
      withDecisionRunTraceContext(run),
      withDiscordContentPrivacy([run.postId]),
    );

    if (Option.isNone(compositionOption)) return;

    const composition = compositionOption.value;

    const rendered = yield* renderValidatedDecisionDocument({ composition }).pipe(
      Effect.provideService(
        DecisionRenderContext,
        createProductionDecisionRenderContext({
          composition: preparedComposition,
          conversation: preparedConversation,
        }),
      ),
    );
    const document = yield* validateTiptapDocument({
      type: "decisions",
      document: rendered,
    });
    const summaryText = yield* decisionSummaryText(document);
    const relatedMembers = [
      ...Array.filter(extraction.relatedMembers, (member) => member.role === "action_owner"),
      ...Array.filter(extraction.relatedMembers, (member) => member.role === "contributor"),
    ];
    const participants = Array.map(relatedMembers, (relatedMember, index) => ({
      id: createId(),
      memberId: relatedMember.memberId,
      role: relatedMember.role,
      rank: index + 1,
    }));
    const captureSuperseded = captureDecisionRunEvent({
      run,
      capture: (session) =>
        session.capture("decision_superseded", {
          post_id: run.postId,
          decision_run_id: run.id,
          reason: "publish_fence",
          $insert_id: `decision-superseded-${run.id}`,
        }),
    });
    const published = yield* db.$transaction(
      Effect.gen(function* () {
        yield* lockResolutionPostInTransaction(run.post.teamId, run.postId);

        const currentPost = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: run.postId },
          select: {
            latestDecisionRunId: true,
            team: { select: teamHeadSelect },
            events: {
              where: { parentId: null },
              orderBy: { sortPath: "desc" },
              take: 1,
              select: { id: true },
            },
          },
        });
        const now = yield* Clock.currentTimeMillis;

        if (currentPost.latestDecisionRunId !== run.id) {
          yield* db.teamMessageBoardPostDecisionRun.update({
            where: { id: run.id },
            data: { status: "superseded", completedAt: new Date(now) },
          });
          yield* captureSuperseded;
          return Option.none();
        }

        const priorEventIds = Array.filterMap(
          [teamHead(currentPost.team).latestActivityId, currentPost.events[0]?.id],
          (id) => Option.fromNullable(id).pipe(Option.filter(isUlid)),
        );
        const publicationTime = Math.max(
          now,
          ...Array.map(priorEventIds, (id) => decodeUlidTime(id) + 1),
        );
        const existing = yield* db.teamMessageBoardPostDecision.findUnique({
          where: { sourceRunId: run.id },
        });
        const decisionId = run.resultDecisionId ?? createId();
        const decision = yield* existing === null
          ? db.teamMessageBoardPostDecision.create({
              data: {
                id: decisionId,
                postId: run.postId,
                sourceRunId: run.id,
                titleText: composition.title,
                document,
                summaryText,
                resolvedById: run.requestedByMemberId,
                crossable: gatheredUnderFirewall(run.privateData?.gatherVersion ?? null),
                createdAt: new Date(publicationTime),
                participants: { create: participants },
              },
            })
          : Effect.succeed(existing);

        yield* createDecisionResourcesInTransaction({
          decisionId: decision.id,
          teamId: run.post.teamId,
          conversation: preparedConversation,
          document,
        }).pipe(Effect.when(() => existing === null));

        yield* db.teamMessageBoardPost.update({
          where: { id: run.postId },
          data: { currentDecisionId: decision.id },
        });
        yield* enqueueDecisionEvents(decision.id).pipe(Effect.when(() => existing === null));

        yield* recordPostResolutionActivityInTransaction({ decision, teamId: run.post.teamId });

        yield* db.teamMessageBoardPostDecisionRun.update({
          where: { id: run.id },
          data: {
            status: "publishing",
            resultDecisionId: decision.id,
            failureReason: null,
            completedAt: null,
          },
        });
        yield* db.teamMessageBoardPostDecisionRunPrivate.update({
          where: { runId: run.id },
          data: { failureCode: null },
        });

        return Option.some(decision);
      }),
    );

    if (Option.isNone(published)) return;

    yield* Effect.annotateCurrentSpan({ "decision.id": published.value.id });

    const deliveryRun = yield* loadActiveDecisionRun({ decisionRunId: run.id });

    if (Option.isNone(deliveryRun)) return;

    yield* deliverPublishedDecision({
      decisionId: published.value.id,
      decisionRunId: run.id,
      postId: run.postId,
      requestedByMemberId: run.requestedByMemberId,
    });
  }),
  onFinalFailure: Effect.fn("decision.failCompositionOrPreservePublished")(function* ({
    decisionRunId,
  }) {
    const db = yield* PrismaService;

    const run = yield* db.teamMessageBoardPostDecisionRun.findUnique({
      where: { id: decisionRunId },
      include: { decision: true },
    });
    if (run === null || run.decision === null) {
      return yield* failDecisionRun({
        decisionRunId,
        failureCode: "composition-failed",
        failureReason:
          "We found the decision but couldn't finish the write-up. Try again in a moment.",
      });
    }

    yield* publishCurrentDecisionRun({
      decisionRunId,
      failureCode: "publication-delivery-incomplete",
    });
  }),
});
