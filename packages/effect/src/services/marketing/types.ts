import type { Milestone } from "#schema/marketing";
import type { MAILING_LISTS_TO_ID, MILESTONES } from "#services/marketing/constants";
import type { Event, EventPayload } from "#services/marketing/events";

export type UserSource = "selfOnboarded" | "waitlist" | "invited" | "autoJoined";
export type MemberSource = "createdWorkspace" | "invited";

export type MilestoneProperty = (typeof MILESTONES)[Milestone]["property"];

/**
 * Loops contact properties used to gate, branch and segment lifecycle
 * campaigns. Timestamps are ISO-8601 strings and are filtered with "is empty"
 * to express "hasn't done X yet". `isWorkspaceOwner` is set once at workspace
 * creation and never overwritten, so non-owners match "is empty".
 *
 * `isPaying` is only ever written once a real Stripe subscription has existed
 * (true while billable, false after churn), so trialing / never-converted
 * owners keep it empty and the "trial ended" filter (`isPaying is empty`) stays
 * valid. `churnedAt` / `resubscribedAt` are overwrite (not set-once) and are
 * cleared (`null`) when the opposite transition happens, so the paid cycle can
 * repeat. `convertedAt` is the one-time first-conversion anchor.
 */
export type UserProperties = {
  onboardingCompletedAt?: string;
  firstWorkspaceAt?: string;
  firstPostAt?: string;
  firstCircleCreatedAt?: string;
  firstMemberInvitedAt?: string;
  firstDmSentAt?: string;
  firstReplyAt?: string;
  firstSubreplyAt?: string;
  firstPostReactionAt?: string;
  firstCommentReactionAt?: string;
  firstDmReactionAt?: string;
  firstInviteAcceptedAt?: string;
  firstCircleJoinedAt?: string;
  firstProviderConnectedAt?: string;
  firstConnectorConnectedAt?: string;
  firstAgentRunAt?: string;
  trialEndsAt?: string;
  convertedAt?: string;
  churnedAt?: string | null;
  resubscribedAt?: string | null;
  isWorkspaceOwner?: boolean;
  isPaying?: boolean;
  plan?: string;
  usesWeb?: boolean;
  usesDesktop?: boolean;
  usesMobile?: boolean;
};

export type UpdateUserPropertiesOptions = UserProperties & UserOrUserId;

export type BaseOnboardUser = {
  onWaitlist?: boolean;
  onWaitlistAt?: Date;
  source?: UserSource;
  mailingLists?: MailingListsToSet;
} & UserProperties;

export interface UserLike {
  id: string;
  firstName?: string | null;
  lastName?: string | null;
  image?: string | null;
  email: string;
}

export interface OrganizationLike {
  id: string;
  name: string;
  logo?: string | null;
}

export interface MemberLike {
  id: string;
}

export type UserOrUserId = { user: UserLike } | { userId: string };
export type OrganizationOrOrganizationId =
  | { organization: OrganizationLike }
  | { organizationId: string };
export type MemberOrMemberId = { member: MemberLike } | { memberId: string };

export type BaseOnboardUserOptions = Partial<UserOrUserId> &
  Partial<OrganizationOrOrganizationId> &
  Partial<MemberOrMemberId>;

export type OnboardUserOptions = Omit<
  BaseOnboardUserOptions,
  "member" | "memberId" | "organization" | "organizationId" | "user" | "userId"
> &
  BaseOnboardUser &
  UserOrUserId;

export type OnboardOptions = OnboardUserOptions;

export type MailingListId = keyof typeof MAILING_LISTS_TO_ID;

export type MailingListsToSet = {
  [K in MailingListId]?: boolean;
};

export type SetMailingListsOptions = {
  lists: MailingListsToSet;
} & UserOrUserId;

export type CaptureEventOptions<E extends Event> = EventPayload<E> & UserOrUserId;

export interface RecordConversionOnceOptions {
  organizationId: string;
  plan: string;
}

export type RecordMilestoneOnceOptions = UserOrUserId & {
  milestone: Milestone;
};

export type UpdateLoopsNameOptions = UserOrUserId & {
  firstName?: string | null;
  lastName?: string | null;
};

export type UpdateLoopsOrgOptions = OrganizationOrOrganizationId & {
  name?: string | null;
  logo?: string | null;
};
