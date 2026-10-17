import type { ReintersectAppNoticeSchema } from "@reintersect/api/apps";
import type { MemberSource } from "$lib/components/circleChat/rowSources";
import type { ChatAuthor } from "$lib/components/circleChat/types";
import type { useAppInvocationActions } from "./appInvocationActions.svelte";

export type AppInvocationKind = "Command" | "MessageAction";

export type AppInvocationStatus = "Running" | "Deferred" | "Answered" | "Failed";

export type AppInvocationVisibility = "Public" | "Private";

export type AppInvocationNotice = typeof ReintersectAppNoticeSchema.Type;

export type AppInvocationPresentation =
  | { readonly kind: "pending" }
  | { readonly kind: "notice"; readonly notice: AppInvocationNotice }
  | { readonly kind: "answer" };

export type AppInvocationActions = ReturnType<typeof useAppInvocationActions>;

export type AppCommandSurface =
  | { readonly kind: "circle"; readonly circleId: string; readonly conversationId: string | null }
  | { readonly kind: "dm"; readonly partnerMemberId: string };

export interface AppInvocationAppRow {
  readonly id?: string;
  readonly name: string;
  readonly iconAssetId?: string | null;
  readonly iconTransformedAt?: number | null;
}

export interface AppInvocationBlockRow {
  readonly id: string;
  readonly appId: string;
  readonly blockType: string;
  readonly summary: string;
}

export interface AppInvocationRow {
  readonly id: string;
  readonly kind: AppInvocationKind;
  readonly name: string;
  readonly label?: string | null;
  readonly appId?: string;
  readonly installId: string;
  readonly invokerMemberId?: string;
  readonly invoker?: MemberSource | null;
  readonly teamId?: string | null;
  readonly postId?: string | null;
  readonly partnerMemberId?: string | null;
  readonly targetCommentId?: string | null;
  readonly targetMessageId?: string | null;
  readonly options?: unknown;
  readonly optionsSummary?: string | null;
  readonly status: AppInvocationStatus;
  readonly visibility?: AppInvocationVisibility | null;
  readonly privateContent?: unknown;
  readonly notice?: unknown;
  readonly failureReason?: string | null;
  readonly failureMessage?: string | null;
  readonly resultCommentId?: string | null;
  readonly resultMessageId?: string | null;
  readonly createdAt: number;
  readonly expiresAt?: number | null;
  readonly app?: AppInvocationAppRow | null;
  readonly blocks?: ReadonlyArray<AppInvocationBlockRow>;
}

export interface AppInvokedBy {
  readonly invocationId: string;
  readonly kind: AppInvocationKind;
  readonly name: string;
  readonly label?: string | null;
  readonly installId: string;
  readonly optionsSummary: string | null;
  readonly invoker: ChatAuthor;
  readonly targetMessageId: string | null;
}

export type AppInvocationMessageBody =
  | { readonly kind: "thinking" }
  | { readonly kind: "failed"; readonly notice: AppInvocationNotice }
  | { readonly kind: "notice"; readonly notice: AppInvocationNotice }
  | { readonly kind: "private"; readonly notice: AppInvocationNotice | null };

export interface BoardInvocationTarget {
  readonly kind: "post" | "reply";
  readonly id: string;
}
