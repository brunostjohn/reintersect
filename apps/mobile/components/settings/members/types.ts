export type WorkspaceMembersFilter = "admins" | "members" | "pending";

export type InviteDeepLinkParam = "invite" | "landing" | "circle";

export type AssignableRole = "admin" | "member";

export type ListLoadState = "loading" | "failed" | "ready";

export type SearchParamValue = string | ReadonlyArray<string> | undefined;

export interface MemberRowUser {
  readonly email: string;
  readonly firstName?: string | null;
  readonly lastName?: string | null;
  readonly name?: string | null;
  readonly image?: string | null;
  readonly imageTransformedAt?: number | Date | null;
}

export interface WorkspaceMemberRowData {
  readonly id: string;
  readonly role: string;
  readonly subtitle?: string | null;
  readonly user?: MemberRowUser;
}

export interface MemberSheetTarget {
  readonly member: WorkspaceMemberRowData;
  readonly isMe: boolean;
}

export interface InviterName {
  readonly firstName?: string | null;
  readonly lastName?: string | null;
  readonly name?: string | null;
}

export interface WorkspaceInviteRowData {
  readonly id: string;
  readonly email: string;
  readonly role?: string | null;
  readonly expiresAt: number;
  readonly user?: InviterName;
}

export interface MemberListEntry {
  readonly kind: "member";
  readonly key: string;
  readonly member: WorkspaceMemberRowData;
  readonly isMe: boolean;
}

export interface InviteListEntry {
  readonly kind: "invite";
  readonly key: string;
  readonly invitation: WorkspaceInviteRowData;
}

export interface SkeletonListEntry {
  readonly kind: "skeleton";
  readonly key: string;
  readonly index: number;
}

export interface ErrorListEntry {
  readonly kind: "error";
  readonly key: string;
  readonly message: string;
}

export type MemberFeedItem = MemberListEntry | SkeletonListEntry | ErrorListEntry;

export type InviteFeedItem = InviteListEntry | SkeletonListEntry | ErrorListEntry;

export interface MembersCounts {
  readonly all: number | undefined;
  readonly admins: number | undefined;
  readonly members: number | undefined;
  readonly pending: number | undefined;
}

export interface BulkInviteOutcome {
  readonly invited: number;
  readonly failedEmails: ReadonlyArray<string>;
}

export interface InviteTarget {
  readonly landingPath: string | undefined;
  readonly circleId: string | undefined;
}
