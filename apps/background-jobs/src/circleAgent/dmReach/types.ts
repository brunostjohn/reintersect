import type { CircleAgentTrigger } from "@reintersect/database/generatedClient";
import type { NumberFormat } from "@reintersect/tiptap/isomorphic/blockUi";
import type { JSONContent } from "@tiptap/core";
import type { DateTime, Option } from "effect";
import type { TurnUser } from "#ai/agentTurnContext";
import type { CircleAudience } from "#circleAgent/toolkitTypes";
import type {
  TagAttrs,
  VisualReplyAudience,
  VisualReplyRoom,
  VisualTag,
} from "#circleAgent/visualReply/index";
import type { DirectMessagePair } from "#services/reintersectSearch/types";
import { Data, Schema } from "effect";

export interface DmReachTurnFacts {
  readonly turnId: string;
  readonly asker: TurnUser;
  readonly audience: CircleAudience;
  readonly inputModalities: ReadonlyArray<string>;
}

export interface DmReachOfferOptions {
  readonly trigger: CircleAgentTrigger;
  readonly external: boolean;
  readonly connected: boolean;
}

export interface RecordDmReadsOptions {
  readonly turnId: string;
  readonly toolName: string;
  readonly pairs: ReadonlyArray<DirectMessagePair>;
}

export interface DmConversationRead {
  readonly pair: DirectMessagePair;
  readonly withMemberId: string;
  readonly withName: string;
  readonly text: string;
  readonly latestMessageId: string;
  readonly newestAt: Date;
  readonly earlierMessageId: Option.Option<string>;
}

export type ReplyDelivery = Data.TaggedEnum<{
  Public: Record<never, never>;
  Private: { readonly outsideMemberIds: ReadonlyArray<string> };
}>;

export const ReplyDelivery = Data.taggedEnum<ReplyDelivery>();

export interface ResolveReplyDeliveryOptions {
  readonly turnId: string;
  readonly circleId: string;
  readonly askerMemberId: string;
}

export interface JoinedMemberIdsOptions {
  readonly circleId: string;
  readonly memberIds: ReadonlyArray<string>;
}

export interface DeliverPrivatelyOptions {
  readonly turnId: string;
  readonly organizationId: string;
  readonly askerMemberId: string;
  readonly circleId: string;
  readonly postId: string;
  readonly document: JSONContent;
  readonly message: string;
}

export interface PrivateReplyMessageOptions {
  readonly markdown: string;
  readonly footer: ReadonlyArray<JSONContent>;
  readonly room: VisualReplyRoom;
  readonly timeZone: string | null;
}

export interface PrivateCardOptions {
  readonly tag: VisualTag;
  readonly audience: Option.Option<VisualReplyAudience>;
}

export interface PrivateQuoteOptions extends PrivateCardOptions {
  readonly zone: DateTime.TimeZone;
}

export interface PrivateTagText {
  readonly clean: (raw: string) => Option.Option<string>;
  readonly attr: (attrs: TagAttrs, name: string) => Option.Option<string>;
}

export interface PrivateValueDisplay {
  readonly format: Option.Option<NumberFormat>;
  readonly unit: Option.Option<string>;
  readonly currency: Option.Option<string>;
}

export class PrivateReplyRecipientUnavailableError extends Schema.TaggedError<PrivateReplyRecipientUnavailableError>()(
  "PrivateReplyRecipientUnavailableError",
  { memberId: Schema.String, message: Schema.String },
) {}
