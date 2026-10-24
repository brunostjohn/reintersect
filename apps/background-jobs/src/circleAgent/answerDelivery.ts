import type { AgentBlockAttrs } from "@reintersect/tiptap/isomorphic";
import type { ReplyFooterEntry } from "./replyTypes";
import type { ReplyDeliveryError } from "./turnOutcomeTypes";
import type { VisualReplyRoom } from "./visualReply";
import type { AgentWriteMember } from "./writeTypes";
import { Effect, Option } from "effect";
import { privateReplyMessage, ReplyDelivery } from "#circleAgent/dmReach/index";
import { agentReplyDocument, plainReplyRoom, replyFooterNodes } from "./document";
import { type CircleAgentOutcomeTurn, CircleAgentWrites } from "./turnOutcomeTypes";
import { PrivateReplyUndeliveredError } from "./writeTypes";

interface AnswerOptions {
  readonly turn: CircleAgentOutcomeTurn;
  readonly member: AgentWriteMember;
  readonly circleId: string;
  readonly answer: string;
  readonly footer: ReadonlyArray<ReplyFooterEntry>;
  readonly block: Option.Option<AgentBlockAttrs>;
  readonly room: VisualReplyRoom;
  readonly timeZone: string | null;
}

export interface PostAnswerOptions extends AnswerOptions {
  readonly delivery: Effect.Effect<ReplyDelivery, ReplyDeliveryError>;
}

const postPublicly = Effect.fn("circleAgent.postAnswerPublicly")(function* ({
  turn,
  member,
  answer,
  footer,
  block,
  room,
}: AnswerOptions) {
  const writes = yield* CircleAgentWrites;

  const content = yield* agentReplyDocument({
    markdown: Option.some(answer),
    footer,
    block,
    room,
  });

  yield* writes.postReply({ turn, member, content });
});

const postPrivately = Effect.fn("circleAgent.postAnswerPrivately")(function* ({
  turn,
  member,
  circleId,
  answer,
  footer,
  block,
  room,
  timeZone,
}: AnswerOptions) {
  const writes = yield* CircleAgentWrites;

  const document = yield* agentReplyDocument({
    markdown: Option.some(answer),
    footer,
    block,
    room: plainReplyRoom(room),
  });
  const message = yield* privateReplyMessage({
    markdown: answer,
    footer: replyFooterNodes({ footer, block }),
    room,
    timeZone,
  });
  const pointer = yield* writes
    .deliverPrivately({
      turnId: turn.id,
      organizationId: member.orgId,
      askerMemberId: member.memberId,
      circleId,
      postId: turn.postId,
      document,
      message,
    })
    .pipe(
      Effect.tapError((cause) =>
        Effect.logWarning("Couldn't deliver a circle agent reply privately", {
          turnId: turn.id,
          cause,
        }),
      ),
      Effect.mapError(() => new PrivateReplyUndeliveredError({ turnId: turn.id })),
    );

  yield* writes.postReply({
    turn,
    member,
    content: pointer,
    excludedMentionIds: [member.memberId],
  });
});

export const postAnswer = Effect.fn("circleAgent.postAnswer")(function* ({
  delivery,
  ...answer
}: PostAnswerOptions) {
  const resolved = yield* delivery;

  yield* Effect.annotateCurrentSpan({
    "circle_agent.turn_id": answer.turn.id,
    "circle_agent.reply_delivery": resolved._tag,
  });

  return yield* ReplyDelivery.$match(resolved, {
    Public: () => postPublicly(answer),
    Private: () => postPrivately(answer),
  });
});
