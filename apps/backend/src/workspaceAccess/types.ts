import type { WorkspaceAccessVia } from "@reintersect/effect/workspaceAccess";

export type WorkspaceAccessReason =
  | "waitlist_disabled"
  | "approved_email"
  | "approved_domain"
  | "connect"
  | "public_link";

export interface WorkspaceAccessOptions {
  readonly userId: string;
  readonly email: string;
  readonly cookieHeader: string | null | undefined;
}

export interface RedeemInviteCodeOptions {
  readonly userId: string;
  readonly email: string;
  readonly rawCode: string;
}

export interface WaitlistUser {
  readonly id: string;
  readonly email: string;
  readonly name: string;
}

export interface JoinWaitlistOptions {
  readonly user: WaitlistUser;
}

export type RecordedApprovalVia = Extract<
  WorkspaceAccessVia,
  "connect" | "email_domain" | "open_signup" | "public_link"
>;

export interface MarkApprovedOptions {
  readonly userId: string;
  readonly email: string;
  readonly via: RecordedApprovalVia;
}

export interface WorkspaceCreationGateOptions {
  readonly authSession: { readonly user: { readonly id: string; readonly email: string } } | null;
  readonly cookieHeader: string | null | undefined;
}
