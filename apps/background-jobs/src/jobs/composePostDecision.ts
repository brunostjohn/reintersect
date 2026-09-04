import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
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
import { loadOrGenerateComposition } from "#decisions/compositionCheckpoint";
import { decisionSummaryText } from "#decisions/decisionText";
import { captureDecisionRunEvent, withDecisionRunTraceContext } from "#decisions/observability";
import { deliverPublishedDecision, publishCurrentDecisionRun } from "#decisions/publication";
import { failDecisionRun, loadActiveDecisionRun } from "#decisions/runState";
import { createJob } from "#lib/jobs/index";

export const ComposePostDecision = createJob({
  id: "compose-post-decision",
  payload: Schema.Struct({ decisionRunId: Schema.String }),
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
        const currentPost = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: run.postId },
          select: { latestDecisionRunId: true },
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

        const existing = yield* db.teamMessageBoardPostDecision.findUnique({
          where: { sourceRunId: run.id },
        });
        const created = existing === null;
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
                participants: { create: participants },
              },
            })
          : Effect.succeed(existing);

        const fenced = yield* db.teamMessageBoardPost.updateMany({
          where: { id: run.postId, latestDecisionRunId: run.id },
          data: { currentDecisionId: decision.id },
        });
        if (fenced.count === 0) {
          if (created) {
            yield* db.teamMessageBoardPostDecision.delete({ where: { id: decision.id } });
          }
          yield* db.teamMessageBoardPostDecisionRun.update({
            where: { id: run.id },
            data: { status: "superseded", completedAt: new Date(now) },
          });
          yield* captureSuperseded;
          return Option.none();
        }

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
