import type { StatusChangeNotificationRequest } from "#notifications/circleChat/types";
import type { CircleStatusOption, ConversationStatusTurn } from "./types.ts";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { CurrentUser } from "@reintersect/effect/services";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { circleChatClientMutators, circleChatSystemMutators } from "@reintersect/zero/mutations";
import { BRUNO_CTX, runMutator } from "@reintersect/zero/test";
import { Array, Effect, Layer, Ref } from "effect";
import { ensureAgentActor } from "#circleAgent/actor";
import { CircleAgentWriteLedger } from "#circleAgent/ledgerTypes";
import { circleAgentSourceKey, claimTurn } from "#circleAgent/turnState";
import { makeCircleAgentWriteLedger } from "#circleAgent/writeLedger";
import { CircleChatNotificationScheduling } from "#notifications/circleChat/scheduling";
import { CircleAgentStatusTurn } from "./types.ts";

export const STATUS_TEST_TIMEOUT = { timeout: 30_000 };

interface SendInOptions {
  readonly teamId?: string;
  readonly text: string;
  readonly at: number;
}

export const sendIn = Effect.fn("test.conversationStatus.sendIn")(function* ({
  teamId = ALL_HANDS_TEAM_ID,
  text,
  at,
}: SendInOptions) {
  const id = createId();

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId,
      id,
      eventId: createUlid(at),
      createdAt: at,
      content: textDocument(text),
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

interface FileIntoOptions {
  readonly teamId?: string;
  readonly messageIds: ReadonlyArray<string>;
  readonly title: string;
}

export const fileInto = Effect.fn("test.conversationStatus.fileInto")(function* ({
  teamId = ALL_HANDS_TEAM_ID,
  messageIds,
  title,
}: FileIntoOptions) {
  const postId = createId();

  yield* ensureAgentActor;
  yield* runMutator(circleChatSystemMutators.applyStructuring, {
    args: {
      teamId,
      requestKey: createId(),
      newConversations: [{ key: "N1", postId, titleText: title }],
      placements: Array.map(messageIds, (messageId) => ({ messageId, conversation: "new:N1" })),
      cardUpdates: [],
      phaseChanges: [],
    },
    ctx: BRUNO_CTX,
  });

  return postId;
});

interface StatusServicesOptions {
  readonly postId: string;
  readonly sourceReplyId: string;
  readonly statuses?: ReadonlyArray<CircleStatusOption>;
  readonly allowedCircleIds?: ReadonlyArray<string>;
  readonly requestMovable?: boolean;
}

export const statusServices = Effect.fn("test.conversationStatus.services")(function* ({
  postId,
  sourceReplyId,
  statuses = [],
  allowedCircleIds = [ALL_HANDS_TEAM_ID],
  requestMovable = true,
}: StatusServicesOptions) {
  const notified = yield* Ref.make<ReadonlyArray<StatusChangeNotificationRequest>>([]);
  const turn = yield* claimTurn({
    sourceKey: circleAgentSourceKey({ kind: "reply", replyId: sourceReplyId }),
    organizationId: REINTERSECT_ORG_ID,
    postId,
    sourceReplyId,
    threadRootId: sourceReplyId,
    triggeredByMemberId: BRUNO_CTX.memberId,
    trigger: "explicit",
  });
  const ledger = yield* makeCircleAgentWriteLedger(turn.id);
  const statusTurn = {
    organizationId: REINTERSECT_ORG_ID,
    circleId: ALL_HANDS_TEAM_ID,
    postId,
    allowedCircleIds,
    statuses,
    requestMovable,
  } satisfies ConversationStatusTurn;
  const layer = Layer.mergeAll(
    Layer.succeed(CurrentUser, BRUNO_CTX),
    Layer.succeed(CircleAgentWriteLedger, ledger),
    Layer.succeed(CircleAgentStatusTurn, statusTurn),
    Layer.succeed(CircleChatNotificationScheduling, {
      statusChanged: (request) => Ref.update(notified, Array.append(request)),
      flushLoopDigest: () => Effect.void,
    }),
  );

  return { turn, layer, notified };
});
