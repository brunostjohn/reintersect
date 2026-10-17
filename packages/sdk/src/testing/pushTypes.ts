import type { SearchObjectVisibility } from "#client/inputTypes";
import type { AppStreamPersona } from "#streamEvents";
import type { ReintersectReplyContent } from "#types";
import type { InvocationOutcomeAnswer } from "./invocationTypes";

export interface ReferenceKey {
  readonly kind: string;
  readonly externalId: string;
}

export interface BlocksInsertPush {
  readonly operation: "blocks.insert";
  readonly blockId: string;
  readonly type: string;
  readonly props: unknown;
  readonly conversationId: string | undefined;
  readonly replyTo: string | undefined;
  readonly circleId: string | undefined;
}

export interface BlocksStatePush {
  readonly operation: "blocks.update" | "blocks.replace";
  readonly blockId: string;
  readonly type: string;
  readonly state: Readonly<Record<string, unknown>>;
  readonly expectedVersion: number | undefined;
}

export interface BlocksUpdateWherePush {
  readonly operation: "blocks.updateWhere";
  readonly type: string;
  readonly stateMatch: Readonly<Record<string, unknown>>;
  readonly state: Readonly<Record<string, unknown>>;
  readonly updatedCount: number;
}

export interface BlocksRevalidatePush {
  readonly operation: "blocks.revalidate";
  readonly blockId: string;
}

export interface ReferencesRevalidatePush {
  readonly operation: "references.revalidate";
  readonly reference: ReferenceKey;
}

export interface ReferencesPush {
  readonly operation: "references.push";
  readonly reference: ReferenceKey;
  readonly fields: Readonly<Record<string, unknown>>;
  readonly version: number;
}

export interface NotificationPush {
  readonly operation: "notifications.send";
  readonly memberId: string;
  readonly text: string;
  readonly link: string | undefined;
}

export interface ReplyPush {
  readonly operation: "replies.create";
  readonly conversationId: string | undefined;
  readonly replyTo: string | undefined;
  readonly circleId: string | undefined;
  readonly content: ReintersectReplyContent;
}

export interface InvocationRespondPush {
  readonly operation: "invocations.respond";
  readonly interactionToken: string;
  readonly answer: InvocationOutcomeAnswer;
  readonly streaming?: true;
}

export interface InvocationUpdatePush {
  readonly operation: "invocations.update";
  readonly interactionToken: string;
  readonly answer: InvocationOutcomeAnswer;
  readonly final: boolean;
}

export interface StreamEventPush {
  readonly operation: "streams.sendEvent";
  readonly circleId: string;
  readonly title: string | undefined;
  readonly threadKey: string | undefined;
  readonly content: ReintersectReplyContent | undefined;
  readonly markdown: string | undefined;
  readonly persona: AppStreamPersona | undefined;
}

export interface SearchObjectUpsertPush {
  readonly operation: "searchObjects.upsert";
  readonly reference: ReferenceKey;
  readonly title: string;
  readonly url: string;
  readonly subtitle: string | undefined;
  readonly body: string | undefined;
  readonly updatedAt: Date;
  readonly visibility: SearchObjectVisibility;
}

export interface SearchObjectRemovePush {
  readonly operation: "searchObjects.remove";
  readonly reference: ReferenceKey;
}

export interface MemoryPush {
  readonly operation: "memories.create";
  readonly text: string;
  readonly circleId: string | undefined;
  readonly aboutMemberId: string | undefined;
  readonly source: { readonly url: string; readonly title: string } | undefined;
}

export type TestPush =
  | BlocksInsertPush
  | BlocksStatePush
  | BlocksUpdateWherePush
  | BlocksRevalidatePush
  | ReferencesRevalidatePush
  | ReferencesPush
  | NotificationPush
  | ReplyPush
  | InvocationRespondPush
  | InvocationUpdatePush
  | StreamEventPush
  | SearchObjectUpsertPush
  | SearchObjectRemovePush
  | MemoryPush;

export type PushOperation = TestPush["operation"];

export type PushOf<O extends PushOperation> = TestPush extends infer P
  ? P extends { readonly operation: infer Op }
    ? O extends Op
      ? P
      : never
    : never
  : never;
