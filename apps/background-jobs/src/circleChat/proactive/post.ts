import type { ProactiveCase } from "@reintersect/effect/schema/circleChat";
import type { SessionCtx } from "@reintersect/zero/helpers";
import type { ProactiveContext, ProactiveSpeech } from "./types.ts";
import { createId } from "@paralleldrive/cuid2";
import { createUlid } from "@reintersect/database/ulid";
import { AnalyticsService } from "@reintersect/effect/services";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { circleChatSystemMutators, PROACTIVE_CITATIONS_MAX } from "@reintersect/zero/mutations";
import { ServerZero } from "@reintersect/zero/server";
import { Array, Cause, Effect, Option } from "effect";
import { structuringCtx } from "#circleChat/place/actor";

interface CaptureProactivePostedOptions {
  readonly context: ProactiveContext;
  readonly ctx: SessionCtx;
  readonly proactiveId: string;
  readonly proactiveCase: ProactiveCase;
}

const captureProactivePosted = Effect.fn("circleChat.proactive.analytics")(
  function* ({ context, ctx, proactiveId, proactiveCase }: CaptureProactivePostedOptions) {
    const analytics = yield* AnalyticsService;

    yield* analytics
      .forSubject({
        circleId: context.circle.teamId,
        memberId: ctx.memberId,
        orgId: context.circle.organizationId,
        userId: ctx.userId,
      })
      .capture("circle_chat_proactive_posted", {
        proactive_id: proactiveId,
        conversation_id: context.card.postId,
        proactive_case: proactiveCase,
        $insert_id: `circle_chat_proactive_posted:${proactiveId}`,
      });
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Couldn't record a proactive message", { cause: Cause.pretty(cause) }),
  ),
);

export interface PostProactiveMessageOptions {
  readonly context: ProactiveContext;
  readonly proactiveCase: ProactiveCase;
  readonly speech: ProactiveSpeech;
}

export const postProactiveMessage = Effect.fn("circleChat.proactive.post")(function* ({
  context,
  proactiveCase,
  speech,
}: PostProactiveMessageOptions) {
  const zero = yield* ServerZero;

  const ctx = yield* structuringCtx({ circle: context.circle, targets: [] });
  const proactiveId = createId();

  yield* zero.runMutator(circleChatSystemMutators.postProactive, {
    args: {
      teamId: context.circle.teamId,
      proactiveId,
      messageId: createId(),
      entryId: createUlid(context.nowMs),
      createdAt: context.nowMs,
      content: textDocument(speech.text),
      kind: proactiveCase,
      postId: context.card.postId,
      decisionId: Option.getOrNull(speech.decisionId),
      relatedPostId: Option.getOrNull(speech.relatedPostId),
      citations: Array.take(speech.citations, PROACTIVE_CITATIONS_MAX),
    },
    ctx,
  });
  yield* captureProactivePosted({ context, ctx, proactiveId, proactiveCase });

  return proactiveId;
});
