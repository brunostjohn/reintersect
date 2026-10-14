import type { SessionCtx } from "@reintersect/zero/helpers";
import type { CircleScope } from "#circleChat/types";
import type { ProposalAnswer } from "./prompt.ts";
import type {
  RunStatusProposalsOptions,
  StatusProposalResult,
  StatusProposalSkipReason,
} from "./types.ts";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { circleChatSystemMutators } from "@reintersect/zero/mutations";
import { ServerZero } from "@reintersect/zero/server";
import { Array, Cause, Clock, Effect, Either, Option, Record } from "effect";
import { runCircleTask } from "#circleChat/circleTask";
import {
  cardMessageIds,
  markCircleTaskApplied,
  writeCircleTaskLog,
} from "#circleChat/circleTaskLog";
import { structuringCtx } from "#circleChat/place/actor";
import { openCircle } from "#circleChat/place/circle";
import { structuringCacheKey } from "#circleChat/prompts/cache";
import { loadTaskRoute } from "#circleChat/route/config";
import { connectedCirclePeerId } from "#services/connectedCircles";
import { reviewProposals } from "./gates.ts";
import { loadProposalContext } from "./load.ts";
import {
  PROPOSAL_MIN_EXAMPLES,
  ProposalAnswerSchema,
  STATUS_PROPOSAL_PROMPT_NAME,
  STRUCTURING_STATUS_PROPOSAL_PROMPT_VERSION,
  statusProposalPromptParts,
} from "./prompt.ts";

const skipped = (reason: StatusProposalSkipReason): StatusProposalResult => ({
  _tag: "Skipped",
  reason,
});

interface CaptureProposalsOptions {
  readonly circle: CircleScope;
  readonly ctx: SessionCtx;
  readonly requestKey: string;
  readonly count: number;
}

const captureProposalsCreated = Effect.fn("circleChat.proposals.analytics")(
  function* ({ circle, ctx, requestKey, count }: CaptureProposalsOptions) {
    const analytics = yield* AnalyticsService;

    yield* analytics
      .forSubject({
        circleId: circle.teamId,
        memberId: ctx.memberId,
        orgId: circle.organizationId,
        userId: ctx.userId,
      })
      .capture("circle_chat_status_proposals_created", {
        proposal_count: count,
        $insert_id: `circle_chat_status_proposals_created:${requestKey}`,
      });
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Couldn't record circle status proposals", { cause: Cause.pretty(cause) }),
  ),
);

export const runStatusProposals = Effect.fn("circleChat.proposals.run")(function* ({
  teamId,
  requestKey,
}: RunStatusProposalsOptions) {
  const db = yield* PrismaService;
  const zero = yield* ServerZero;
  const nowMs = yield* Clock.currentTimeMillis;

  const opened = yield* openCircle(teamId);

  if (Either.isLeft(opened)) return skipped(opened.left);

  const circle = opened.right;
  const context = yield* loadProposalContext(teamId);

  if (context.slots === 0) return skipped("proposals_pending");
  if (context.cards.length < PROPOSAL_MIN_EXAMPLES) return skipped("too_few_conversations");

  const aliased = Array.map(context.cards, (card, index) => [`C${index + 1}`, card] as const);
  const aliases = new Map(Array.map(aliased, ([alias, card]) => [alias, card.id] as const));
  const review = (answer: ProposalAnswer) =>
    reviewProposals({ answer, aliases, takenLabels: context.takenLabels, slots: context.slots });
  const route = yield* loadTaskRoute("status_proposal");
  const connected = yield* connectedCirclePeerId(teamId);
  const promptOptions = {
    cards: aliased,
    people: context.people,
    statusSet: context.statusSet,
    takenLabels: context.takenLabels,
    slots: context.slots,
    at: new Date(nowMs).toISOString(),
  };
  const privacy = Option.isSome(connected);
  const result = yield* runCircleTask({
    spec: {
      schema: ProposalAnswerSchema,
      prompt: {
        ...statusProposalPromptParts(promptOptions),
        cacheKey: structuringCacheKey({ task: "status_proposal", scopeId: teamId }),
      },
      promptName: STATUS_PROPOSAL_PROMPT_NAME,
      promptVersion: STRUCTURING_STATUS_PROPOSAL_PROMPT_VERSION,
      problems: (answer) => review(answer).problems,
    },
    route,
    context: {
      organizationId: circle.organizationId,
      teamId,
      task: "status_proposal",
      role: "primary",
      pass: "weekly",
    },
    requestKey,
    privacy,
  });
  const reviewed = Option.map(result.answer, (answer) => review(answer).accepted);
  const logId = yield* writeCircleTaskLog({
    subject: {
      teamId,
      task: "status_proposal",
      pass: "weekly",
      requestKey,
      day: null,
      promptName: STATUS_PROPOSAL_PROMPT_NAME,
      promptVersion: STRUCTURING_STATUS_PROPOSAL_PROMPT_VERSION,
      privacy,
      postIds: Array.map(context.cards, ({ id }) => id),
      messageIds: cardMessageIds(context.cards),
      aliases: Record.fromEntries(aliases),
      input: {
        ...promptOptions,
        cards: Array.map(aliased, ([alias, card]) => ({ alias, card })),
      },
    },
    result,
    reviewed,
  });

  const accepted = Option.getOrElse(reviewed, () => []);

  yield* Effect.annotateCurrentSpan({
    "circle_chat.proposals.accepted": accepted.length,
    "circle_chat.proposals.problems": result.problems.length,
  });

  if (!Array.isNonEmptyReadonlyArray(accepted)) {
    return { _tag: "Proposed", proposedIds: [] } satisfies StatusProposalResult;
  }

  const ctx = yield* structuringCtx({ circle, targets: [] });
  const proposals = Array.map(accepted, ({ label, phase, examplePostIds }, index) => ({
    id: createId(),
    label,
    phase,
    examplePostIds,
    position: context.nextPosition + index,
  }));

  yield* zero.runMutator(circleChatSystemMutators.proposeStatuses, {
    args: { teamId, requestKey, proposals },
    ctx,
  });

  const written = yield* db.circleStatus.findMany({
    where: { teamId, id: { in: Array.map(proposals, ({ id }) => id) } },
    orderBy: [{ position: "asc" }, { id: "asc" }],
    select: { id: true },
  });
  const proposedIds = Array.map(written, ({ id }) => id);

  yield* markCircleTaskApplied(logId).pipe(
    Effect.when(() => Array.isNonEmptyReadonlyArray(proposedIds)),
  );
  yield* captureProposalsCreated({ circle, ctx, requestKey, count: proposedIds.length }).pipe(
    Effect.when(() => Array.isNonEmptyReadonlyArray(proposedIds)),
  );

  return { _tag: "Proposed", proposedIds } satisfies StatusProposalResult;
});
