import type { ProactiveCase } from "@reintersect/chat-structuring/script";
import type { CardState } from "./cards";
import type { Assignment } from "./labels";
import type { InstanceContext, PlannedMessage } from "./messages";
import type { CardOp } from "./types";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/database/circleAgent";
import { promotesChatConversation } from "@reintersect/database/circleChat";
import { Array, HashMap, HashSet, Option, Order } from "effect";
import { foldCard, openCard } from "./cards";
import { correctionsFor, scriptDecisionOps } from "./corrections";
import { labelMessages } from "./labels";
import { plannedMessages, plannedReactions, untilMs } from "./messages";
import { conversationPostId, structureOps } from "./structureOps";

export type FiledMessage = PlannedMessage & Assignment;

export interface ProactivePlan {
  readonly id: string;
  readonly messageId: string;
  readonly key: string;
  readonly kind: ProactiveCase;
  readonly createdAt: number;
}

export interface ConversationPlan {
  readonly key: string;
  readonly postId: string;
  readonly createdAt: number;
  readonly card: CardState;
  readonly messages: ReadonlyArray<FiledMessage>;
  readonly mergedIntoKey: Option.Option<string>;
  readonly sentReplies: ReadonlyArray<FiledMessage>;
  readonly promoted: Option.Option<FiledMessage>;
}

interface PromotionState {
  readonly fromChat: boolean;
  readonly promotedAt: number | null;
  readonly by: Option.Option<FiledMessage>;
}

const UNPROMOTED: PromotionState = { fromChat: true, promotedAt: null, by: Option.none() };

const promotionOf = (sentReplies: ReadonlyArray<FiledMessage>) =>
  Array.reduce(sentReplies, UNPROMOTED, (post, reply) =>
    promotesChatConversation(post, reply.actorId)
      ? { ...post, promotedAt: reply.createdAt, by: Option.some(reply) }
      : post,
  ).by;

const PROACTIVE_TEXT: Readonly<Record<ProactiveCase, string>> = {
  reopens: "This might reopen an earlier decision.",
  same_topic: "This is being talked about somewhere else too.",
  stuck: "This sounded agreed a while ago and nobody has made it a decision yet.",
  who_knows: "Nobody has answered this yet, and someone who worked on it before might know.",
  triage: "This looks like a problem report. Here's what's known so far and who might look.",
  call_recall: "This came up on a call, and the call has more on it.",
  follow_up: "There's an open follow-up on this conversation.",
  overlap: "Another circle is working on this too, so there's a shared conversation for both.",
};

const proactiveMessages = (context: InstanceContext, keys: HashSet.HashSet<string>) =>
  Array.filterMap(context.instance.script.expectations.proactive, (expectation) => {
    if (!expectation.speak || expectation.atMs > untilMs(context)) return Option.none();
    if (!HashSet.has(keys, expectation.conversation)) return Option.none();

    const kind = expectation.case;
    const messageKey = `proactive:${expectation.conversation}:${expectation.atMs}`;
    const createdAt = context.instance.startMs + expectation.atMs;
    const message: FiledMessage = {
      scriptId: messageKey,
      id: context.id(`message:${messageKey}`),
      atMs: expectation.atMs,
      createdAt,
      personId: "reintersect",
      actorId: CIRCLE_AGENT_ACTOR_ID,
      memberId: Option.none(),
      text: PROACTIVE_TEXT[kind],
      editedAt: Option.none(),
      replyToScriptId: Option.none(),
      pinned: true,
      gold: expectation.conversation,
      mentions: [],
      references: [],
      attachments: [],
      key: Option.some(expectation.conversation),
      filing: "explicit",
    };

    return Option.some({
      message,
      plan: {
        id: context.id(`proactive:${messageKey}`),
        messageId: message.id,
        key: expectation.conversation,
        kind,
        createdAt,
      } satisfies ProactivePlan,
    });
  });

const byCreatedAt = Order.mapInput(Order.number, ({ createdAt }: FiledMessage) => createdAt);

export const planInstance = (
  context: InstanceContext,
  extraOps: (key: string) => ReadonlyArray<CardOp> = () => [],
) => {
  const planned = plannedMessages(context);
  const ops = structureOps(context, planned);
  const corrections = correctionsFor(context);
  const labels = labelMessages({
    messages: planned,
    filedOnSend: ops.filedOnSend,
    placements: ops.placements,
    labelOps: corrections.labelOps,
  });
  const scripted = Array.map(
    planned,
    (message): FiledMessage => ({
      ...message,
      ...Option.getOrElse(HashMap.get(labels.assignments, message.id), () => ({
        key: Option.none<string>(),
        filing: "pending" as const,
      })),
    }),
  );
  const liveKeys = HashSet.fromIterable(Array.getSomes(Array.map(scripted, ({ key }) => key)));
  const proactive = proactiveMessages(context, liveKeys);
  const messages = Array.sort(
    [...scripted, ...Array.map(proactive, ({ message }) => message)],
    byCreatedAt,
  );
  const openedAt = HashMap.fromIterable(
    Array.map(ops.opened, ({ key, atMs }) => [key, atMs] as const),
  );
  const keys = Array.dedupe([...HashSet.toValues(liveKeys), ...HashMap.keys(labels.merged)]);
  const cardOps = [...ops.cardOps, ...corrections.cardOps, ...scriptDecisionOps(context)];
  const sentExplicit = HashSet.fromIterable([
    ...ops.filedOnSend,
    ...Array.map(proactive, ({ message }) => message.id),
  ]);

  const conversations = Array.map(keys, (key): ConversationPlan => {
    const inConversation = Array.filter(messages, (message) => Option.contains(message.key, key));
    const firstAt = Array.match(inConversation, {
      onEmpty: () => context.nowMs,
      onNonEmpty: (filed) => Array.headNonEmpty(filed).createdAt,
    });
    const createdAt = Math.min(
      firstAt,
      Option.getOrElse(HashMap.get(openedAt, key), () => firstAt),
      Option.getOrElse(HashMap.get(labels.createdAt, key), () => firstAt),
    );
    const lastMessageAt = Array.reduce(inConversation, createdAt, (latest, { createdAt: at }) =>
      Math.max(latest, at),
    );
    const card = foldCard(openCard(key, createdAt, lastMessageAt), [
      ...Array.filter(cardOps, (op) => op.key === key),
      ...extraOps(key),
      { kind: "sweep", key, atMs: context.nowMs, changeId: context.id(`quiet:${key}`) },
    ]);

    const sentReplies = Array.filter(
      messages,
      ({ id, gold }) => gold === key && HashSet.has(sentExplicit, id),
    );

    return {
      key,
      postId: conversationPostId(context, key),
      createdAt,
      card,
      messages: inConversation,
      mergedIntoKey: HashMap.get(labels.merged, key),
      sentReplies,
      promoted: promotionOf(sentReplies),
    };
  });

  return {
    context,
    messages,
    reactions: plannedReactions(context, planned),
    conversations,
    proactive: Array.map(proactive, ({ plan }) => plan),
  };
};

export type InstancePlan = ReturnType<typeof planInstance>;
