import type {
  AppInstallKind,
  AppInvocationKind,
  AppInvocationVisibility,
  AppMessageActionContext,
} from "@reintersect/database/generatedClient";
import type { AppMessageActionContextLevel } from "@reintersect/effect/services";
import type { ActorIdentityKind } from "@reintersect/effect/utils";
import type { JSONContent } from "@tiptap/core";
import type { Option } from "effect";
import type {
  AppDmMessageTarget,
  AppReplyInstall,
  AppReplyTarget,
  AppReplyTargetRequest,
} from "#public/apps/types";

export interface InvocationActor {
  readonly memberId: string;
  readonly userId: string;
  readonly orgId: string;
}

export interface InvocationInstall extends AppReplyInstall {
  readonly kind: AppInstallKind;
  readonly manifest: unknown;
}

export type InvocationPlacement =
  | { readonly kind: "circle"; readonly teamId: string; readonly request: AppReplyTargetRequest }
  | { readonly kind: "dm"; readonly target: AppDmMessageTarget };

export interface InvocationRow {
  readonly id: string;
  readonly kind: AppInvocationKind;
  readonly name: string;
  readonly invokerMemberId: string;
  readonly teamId: string | null;
  readonly postId: string | null;
  readonly partnerMemberId: string | null;
  readonly targetCommentId: string | null;
  readonly targetMessageId: string | null;
}

export interface UpdatableInvocation extends InvocationRow {
  readonly organizationId: string;
  readonly installId: string;
  readonly visibility: AppInvocationVisibility | null;
  readonly context: AppMessageActionContext | null;
  readonly resultCommentId: string | null;
  readonly resultMessageId: string | null;
  readonly notice: unknown;
}

export interface InvocationPosted {
  readonly resultCommentId?: string;
  readonly resultMessageId?: string;
  readonly blockId?: string;
}

export interface CircleDraft {
  readonly kind: "circle";
  readonly target: AppReplyTarget;
  readonly actorId: string;
  readonly content: JSONContent;
  readonly blockId: Option.Option<string>;
}

export interface DmDraft {
  readonly kind: "dm";
  readonly target: AppDmMessageTarget;
  readonly content: JSONContent;
  readonly blockId: Option.Option<string>;
}

export type PublicDraft = CircleDraft | DmDraft;

export interface ActionContextAuthor {
  readonly id: string;
  readonly kind: ActorIdentityKind;
  readonly memberId: string | null;
  readonly displayName: string;
}

export interface ActionContextMessage {
  readonly id: string;
  readonly text: string;
  readonly author: ActionContextAuthor;
  readonly createdAt: Date;
}

export interface NamedMember {
  readonly id: string;
  readonly user: { readonly name: string };
}

export interface ActionTarget {
  readonly host: "conversation" | "reply" | "chat_message" | "dm_message";
  readonly message: ActionContextMessage;
  readonly conversationId: string | null;
  readonly teamId: string | null;
  readonly partnerMemberId: string | null;
  readonly targetCommentId: string | null;
  readonly targetMessageId: string | null;
  readonly content: JSONContent;
}

export interface BuildActionContextOptions {
  readonly level: AppMessageActionContextLevel;
  readonly target: ActionTarget;
  readonly invokerMemberId: string;
}
