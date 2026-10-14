import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import type { MessageLabel, Placement } from "@reintersect/chat-structuring/rules";
import type { PlacementRequest } from "@reintersect/chat-structuring/simulate";
import {
  INLINE_REPLY_NEW_OVERRIDE,
  newConversationKey,
  SMALLTALK,
} from "@reintersect/chat-structuring/contract";
import { RULE_CONFIDENCE } from "@reintersect/chat-structuring/rules";
import {
  acceptsProposal,
  FRONTIER_SIMULATION,
  isFrozen,
} from "@reintersect/chat-structuring/simulate";
import { Array, Option, pipe } from "effect";

export type MoveDecision = "place" | "confirm" | "hold";

export interface CurrentState {
  readonly label: Option.Option<MessageLabel>;
  readonly overridable: boolean;
  readonly arrivedAtMs: number;
}

const opensNew = (conversation: string) => Option.isSome(newConversationKey(conversation));

const filedLabel = (labels: ReadonlyMap<string, MessageLabel>, messageId: string | undefined) =>
  pipe(
    Option.fromNullable(messageId),
    Option.flatMap((id) => Option.fromNullable(labels.get(id))),
    Option.filter(({ conversation }) => conversation !== SMALLTALK),
  );

export const currentStateOf = (
  request: Pick<PlacementRequest, "labels">,
  message: ChatMessage,
): CurrentState => {
  const label = Option.fromNullable(request.labels.get(message.id));
  const parent = filedLabel(request.labels, message.replyToId);

  return {
    label,
    overridable: Option.exists(label, ({ conversation }) =>
      Option.exists(parent, (filed) => filed.conversation === conversation),
    ),
    arrivedAtMs: Date.parse(message.editedAt ?? message.createdAt),
  };
};

export interface DecideMoveOptions {
  readonly current: CurrentState;
  readonly placement: Placement;
  readonly nowMs: number;
}

export const decideMove = ({ current, placement, nowMs }: DecideMoveOptions): MoveDecision =>
  Option.match(current.label, {
    onNone: () => "place",
    onSome: (label) => {
      const frozen = isFrozen({
        arrivedAtMs: current.arrivedAtMs,
        nowMs,
        config: FRONTIER_SIMULATION,
      });
      const accepted = acceptsProposal({
        current: {
          conversation: Option.some(label.conversation),
          confidence: label.confidence,
          provisional: label.provisional,
          pinned: false,
          overridable: current.overridable,
          arrivedAtMs: current.arrivedAtMs,
        },
        proposal: {
          conversation: placement.conversation,
          confidence: placement.confidence,
          provisional: placement.provisional,
          opensNew: opensNew(placement.conversation),
        },
        config: FRONTIER_SIMULATION,
      });

      if (frozen || !accepted) return "hold";

      return label.conversation === placement.conversation ? "confirm" : "place";
    },
  });

export interface ReplyPriorOptions {
  readonly placements: ReadonlyArray<Placement>;
  readonly request: Pick<PlacementRequest, "targets" | "labels">;
}

const withReplyPrior = (placement: Placement, parent: MessageLabel): Placement => {
  if (placement.conversation === parent.conversation) return { ...placement, overridable: true };
  if (opensNew(placement.conversation) && placement.confidence >= INLINE_REPLY_NEW_OVERRIDE) {
    return placement;
  }

  return {
    ...placement,
    conversation: parent.conversation,
    confidence: RULE_CONFIDENCE.inlineReply,
    provisional: parent.provisional,
    overridable: true,
    source: "tier0:inlineReply",
  };
};

export const applyInlineReplyPrior = ({ placements, request }: ReplyPriorOptions) => {
  const byId = new Map(
    Array.map(placements, (placement) => [placement.messageId, placement] as const),
  );
  const ordered = Array.filterMap(request.targets, ({ id }) => Option.fromNullable(byId.get(id)));

  return Array.mapAccum(ordered, request.labels, (labels, placement) => {
    const message = Array.findFirst(request.targets, ({ id }) => id === placement.messageId);
    const parent = Option.flatMap(message, ({ replyToId }) => filedLabel(labels, replyToId));
    const next = Option.match(parent, {
      onNone: () => placement,
      onSome: (filed) => withReplyPrior(placement, filed),
    });

    return [
      new Map([
        ...labels,
        [
          next.messageId,
          {
            conversation: next.conversation,
            confidence: next.confidence,
            provisional: next.provisional,
          },
        ],
      ]),
      next,
    ];
  })[1];
};
