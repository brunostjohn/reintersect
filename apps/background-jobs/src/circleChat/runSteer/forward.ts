import type { RunSteerMessage, RunSteerTarget } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { getReplyPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import {
  documentNode,
  paragraphNode,
  textNode,
  textParagraphNode,
} from "@reintersect/tiptap/isomorphic";
import { aiSteerSystemMutators, forwardedSteerRowId } from "@reintersect/zero/mutations";
import { ServerZero } from "@reintersect/zero/server";
import { Array, Clock, Effect, Option, pipe, String } from "effect";
import { ensureAgentActor } from "#circleAgent/actor";
import {
  RUN_STEER_FORWARD_LINK,
  RUN_TASK_FALLBACK,
  runSteerForwardHeader,
} from "#circleAgent/copy";
import { structuringCtx } from "#circleChat/place/actor";
import { QueuedMessageScheduling } from "#services/queuedMessageScheduling";
import { RunSteerForward } from "./types";

export const steerMessagePermalink = ({
  target,
  message,
}: Pick<ForwardSteerOptions, "target" | "message">) =>
  getReplyPermalink({
    origin: appUrl,
    teamSlug: target.circle.slug,
    postId: message.postId,
    replyId: message.id,
    parentReplyId: message.repliesToId,
  });

export const forwardedSteerHeader = ({
  target,
  message,
}: Pick<ForwardSteerOptions, "target" | "message">) =>
  runSteerForwardHeader({
    authorName: message.authorName,
    conversation: String.isNonEmpty(target.conversationTitle)
      ? target.conversationTitle
      : RUN_TASK_FALLBACK,
    circle: target.circle.name,
    owner: Option.liftPredicate(
      target.ownerName,
      () => message.authorMemberId !== target.ownerMemberId,
    ),
  });

export const forwardedSteerContent = (options: Pick<ForwardSteerOptions, "target" | "message">) =>
  documentNode([
    textParagraphNode(forwardedSteerHeader(options)),
    paragraphNode([
      textNode(RUN_STEER_FORWARD_LINK, [
        { type: "link", attrs: { href: steerMessagePermalink(options) } },
      ]),
    ]),
    {
      type: "blockquote",
      content: pipe(
        String.split(options.message.text, "\n"),
        Array.map(String.trim),
        Array.filter(String.isNonEmpty),
        Array.map(textParagraphNode),
      ),
    },
  ]);

export interface ForwardSteerOptions {
  readonly target: RunSteerTarget;
  readonly message: RunSteerMessage;
}

export const forwardSteer = Effect.fn("circleChat.runSteer.forward")(function* ({
  target,
  message,
}: ForwardSteerOptions) {
  const db = yield* PrismaService;
  const zero = yield* ServerZero;
  const queue = yield* Effect.serviceOption(QueuedMessageScheduling);

  const now = yield* Clock.currentTimeMillis;
  const queueRowId = forwardedSteerRowId(target.runId, message.id);
  const fromOwner = message.authorMemberId === target.ownerMemberId;
  const ctx = yield* ensureAgentActor.pipe(
    Effect.andThen(
      structuringCtx({ circle: { organizationId: target.circle.organizationId }, targets: [] }),
    ),
  );

  yield* Effect.annotateCurrentSpan({
    "gen_ai.conversation.id": target.runId,
    "circle_chat.run_steer.message_id": message.id,
    "circle_chat.run_steer.from_owner": fromOwner,
  });

  const forwarded = yield* zero
    .runMutator(aiSteerSystemMutators.forwardSteer, {
      args: {
        conversationId: target.runId,
        queueRowId,
        eventId: createUlid(now),
        userMessageId: createId(),
        authorMemberId: message.authorMemberId,
        content: forwardedSteerContent({ target, message }),
      },
      ctx,
    })
    .pipe(
      Effect.andThen(
        db.memberAgentConversationQueuedMessage.findUnique({
          where: { id: queueRowId },
          select: { id: true },
        }),
      ),
      Effect.map((row) =>
        row === null
          ? RunSteerForward.Ended()
          : RunSteerForward.Forwarded({ queueRowId, fromOwner }),
      ),
      Effect.catchTags({
        NotAllowedException: () => Effect.succeed(RunSteerForward.Unsupported()),
        NoSuchElementException: () => Effect.succeed(RunSteerForward.Ended()),
      }),
    );

  yield* Effect.annotateCurrentSpan({ "circle_chat.run_steer.forward": forwarded._tag });
  yield* Effect.transposeMapOption(
    Option.filter(queue, () => forwarded._tag === "Forwarded"),
    (scheduling) =>
      scheduling
        .scheduleQueueDrainSafetyNet({
          conversationId: target.runId,
          idempotencyKey: `${queueRowId}-drain`,
        })
        .pipe(
          Effect.catchTags({
            AddJobError: (cause) =>
              Effect.logWarning("Couldn't schedule the drain after a forwarded steer", { cause }),
            GetQueueError: (cause) =>
              Effect.logWarning("Couldn't schedule the drain after a forwarded steer", { cause }),
          }),
        ),
  );

  return forwarded;
});
