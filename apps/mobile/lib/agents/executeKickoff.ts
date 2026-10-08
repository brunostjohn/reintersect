import type { ConversationType } from "@reintersect/database/browser";
import type { ExecuteSystemEventData } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import { m } from "@reintersect/copy/messages";
import { EXECUTE_SYSTEM_EVENT_KIND } from "@reintersect/database/browser";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { ExecuteSystemEventDataSchema } from "@reintersect/effect/schema";
import { Option, Schema } from "effect";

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

export interface ExecuteKickoff {
  readonly postId: string;
  readonly startedAt: number;
  readonly source: ExecuteKickoffSource;
  readonly model: ExecuteKickoffModel | null;
  readonly note: JSONContent | null;
}

interface KickoffSystemEvent {
  readonly kind: string;
  readonly data: unknown;
  readonly createdAt: number;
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

export const toExecuteKickoff = (systemEvent: KickoffSystemEvent | null | undefined) =>
  Option.fromNullable(systemEvent).pipe(
    Option.filter(({ kind }) => kind === EXECUTE_SYSTEM_EVENT_KIND),
    Option.flatMap(({ data, createdAt }) =>
      Option.map(
        Schema.decodeUnknownOption(ExecuteSystemEventDataSchema)(data),
        (decoded): ExecuteKickoff => ({
          postId: decoded.postId,
          startedAt: createdAt,
          source: sourceOf(decoded),
          model: modelOf(decoded),
          note: decoded.note === undefined ? null : (decoded.note as JSONContent),
        }),
      ),
    ),
  );

interface FirstReplyModel {
  readonly modelProvider?: string | null;
  readonly modelId?: string | null;
  readonly reasoningEffort?: string | null;
}

interface StartedWithOptions {
  readonly kickoff: ExecuteKickoff;
  readonly conversationType: ConversationType;
  readonly firstReply: FirstReplyModel | null | undefined;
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

interface KickoffPerson {
  readonly id: string;
  readonly user?: { readonly name?: string | null; readonly firstName?: string | null } | null;
}

interface RequesterLabelOptions {
  readonly requester: KickoffPerson | null | undefined;
  readonly viewerId: string | undefined;
}

export const kickoffRequesterLabel = ({ requester, viewerId }: RequesterLabelOptions) => {
  if (!requester) return m.circles_former_member_sentence_start();
  if (requester.id === viewerId) return m.common_labels_you();

  return userDisplayName(requester.user);
};

interface ReplyLabelOptions extends RequesterLabelOptions {
  readonly author: KickoffPerson | null | undefined;
}

export const kickoffReplyLabel = ({ author, requester, viewerId }: ReplyLabelOptions) => {
  const name = author?.user?.firstName || userDisplayName(author?.user, "");

  if (!author) return m.agents_execute_kickoff_unnamed_reply_link();
  if (author.id === viewerId) return m.agents_execute_kickoff_own_reply_link();
  if (author.id === requester?.id) return m.agents_execute_kickoff_their_reply_link();

  return name
    ? m.agents_execute_kickoff_reply_link({ name })
    : m.agents_execute_kickoff_unnamed_reply_link();
};
