import type { ConversationType } from "@reintersect/database/browser";
import type { ExecuteSystemEventData } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type { ConversationEventRow, MessageAuthor } from "./eventsToChatMessages";
import { EXECUTE_SYSTEM_EVENT_KIND } from "@reintersect/database/browser";
import { ExecuteSystemEventDataSchema } from "@reintersect/effect/schema";
import { Option, Schema } from "effect";
import { toMessageAuthor } from "./eventsToChatMessages";

export type ExecuteKickoffSource =
  | { readonly kind: "conversation" }
  | { readonly kind: "reply"; readonly replyId: string }
  | {
      readonly kind: "call";
      readonly callId: string;
      readonly fromMs: number;
      readonly toMs: number;
    };

export interface ExecuteKickoffModel {
  readonly conversationType: ConversationType;
  readonly modelProvider: string | null;
  readonly modelId: string | null;
  readonly reasoningEffort: string | null;
}

export interface ExecuteKickoffRow {
  readonly eventId: string;
  readonly postId: string;
  readonly startedAt: number;
  readonly requester: MessageAuthor | null;
  readonly source: ExecuteKickoffSource;
  readonly model: ExecuteKickoffModel | null;
  readonly note: JSONContent | null;
}

const sourceOf = ({ call, focusReplyId }: ExecuteSystemEventData): ExecuteKickoffSource => {
  if (call !== undefined) {
    return { kind: "call", callId: call.callId, fromMs: call.fromMs, toMs: call.toMs };
  }
  if (focusReplyId !== undefined) return { kind: "reply", replyId: focusReplyId };

  return { kind: "conversation" };
};

const modelOf = ({ model }: ExecuteSystemEventData): ExecuteKickoffModel | null =>
  model === undefined
    ? null
    : {
        conversationType: model.conversationType,
        modelProvider: model.modelProvider,
        modelId: model.modelId,
        reasoningEffort: model.reasoningEffort ?? null,
      };

export const toExecuteKickoffRow = (event: ConversationEventRow): ExecuteKickoffRow | null => {
  const { systemEvent } = event;

  if (!systemEvent || systemEvent.kind !== EXECUTE_SYSTEM_EVENT_KIND) return null;

  return Option.match(Schema.decodeUnknownOption(ExecuteSystemEventDataSchema)(systemEvent.data), {
    onNone: () => null,
    onSome: (data): ExecuteKickoffRow => ({
      eventId: event.id,
      postId: data.postId,
      startedAt: systemEvent.createdAt,
      requester:
        toMessageAuthor({
          author: systemEvent.actor,
          authorId: systemEvent.actorId ?? undefined,
        }) ?? null,
      source: sourceOf(data),
      model: modelOf(data),
      note: data.note === undefined ? null : (data.note as JSONContent),
    }),
  });
};

interface StartedWithOptions {
  readonly kickoff: ExecuteKickoffRow;
  readonly conversationType: ConversationType;
  readonly firstReply: ConversationEventRow["assistantMessage"];
}

export const kickoffStartedWith = ({
  kickoff,
  conversationType,
  firstReply,
}: StartedWithOptions): ExecuteKickoffModel | null => {
  if (kickoff.model !== null) return kickoff.model;
  if (!firstReply?.modelId) return null;

  return {
    conversationType,
    modelProvider: firstReply.modelProvider ?? null,
    modelId: firstReply.modelId,
    reasoningEffort: firstReply.reasoningEffort ?? null,
  };
};
