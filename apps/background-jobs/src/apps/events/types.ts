import type { ActorIdentityRow } from "@reintersect/database";
import type { AppInstallKind, TeamVisibility } from "@reintersect/database/generatedClient";
import type { EnqueueAppLifecycleOptions } from "@reintersect/effect/services";
import type { JSONContent } from "@tiptap/core";

export type CircleEventType =
  | "decision.published"
  | "decision.updated"
  | "call.recapReady"
  | "post.created"
  | "reply.created"
  | "app.mentioned"
  | "message.filed"
  | "conversation.updated"
  | "conversation.agreed";

export interface EventInstall {
  readonly id: string;
  readonly kind: AppInstallKind;
  readonly memberId: string | null;
  readonly scopes: ReadonlyArray<string>;
  readonly events: ReadonlyArray<string>;
}

export interface EventCircle {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly orgId: string;
  readonly visibility: TeamVisibility;
  readonly external: boolean;
}

export type QueuedAppEvent = EnqueueAppLifecycleOptions;

export interface EventAuthorRow extends ActorIdentityRow {
  readonly appInstallId: string | null;
}

export interface ConversationSourceRef {
  readonly kind: "post" | "reply";
  readonly id: string;
}

export interface ConversationEventSource {
  readonly kind: "post" | "reply";
  readonly id: string;
  readonly conversationId: string | null;
  readonly conversationTitle: JSONContent | null;
  readonly parentReplyId: string | null;
  readonly chatMessage: boolean;
  readonly content: JSONContent;
  readonly createdAt: Date;
  readonly circle: EventCircle;
  readonly author: EventAuthorRow;
}

export interface KeyedAppEvent<Payload> {
  readonly key: string;
  readonly payload: Payload;
}

export interface AppCardEventsOptions {
  readonly teamId: string;
  readonly organizationId: string;
  readonly postIds: ReadonlyArray<string>;
}
