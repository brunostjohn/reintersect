import type { JSONContent } from "@tiptap/core";
import type { Option } from "effect";

export interface AppReplyParent {
  readonly id: string;
  readonly createdAt: Date;
  readonly internal: boolean;
}

export interface AppBoardReplyTarget {
  readonly kind: "board";
  readonly teamId: string;
  readonly postId: string;
  readonly countsInFeed: boolean;
  readonly parent: Option.Option<AppReplyParent>;
}

export interface AppChatMessageTarget {
  readonly kind: "chat";
  readonly teamId: string;
  readonly postId: string | null;
  readonly countsInFeed: boolean;
  readonly replyToMessageId: string | null;
}

export type AppReplyTarget = AppBoardReplyTarget | AppChatMessageTarget;

export type AppReplyTargetRequest =
  | { readonly conversationId: string }
  | { readonly replyTo: string }
  | { readonly circleId: string };

export interface AppendAppReplyOptions<Target extends AppReplyTarget = AppReplyTarget> {
  readonly target: Target;
  readonly actorId: string;
  readonly content: JSONContent;
  readonly claimBlockId: Option.Option<string>;
}

export interface AppendedAppReply {
  readonly commentId: string;
  readonly eventId: string;
  readonly createdAt: Date;
}

export interface AppReplyInstall {
  readonly installId: string;
  readonly appId: string;
  readonly workspaceId: string;
}

export interface AppDmMessageTarget {
  readonly fromMemberId: string;
  readonly toMemberId: string;
  readonly replyToMessageId: string | null;
}

export interface AppendAppDmMessageOptions {
  readonly target: AppDmMessageTarget;
  readonly install: AppReplyInstall;
  readonly invocationId: string;
  readonly content: JSONContent;
  readonly claimBlockId: Option.Option<string>;
}
