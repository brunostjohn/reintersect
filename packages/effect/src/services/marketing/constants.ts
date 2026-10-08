import type { Milestone } from "#schema/marketing";
import type { Event } from "#services/marketing/events";
import type { UserProperties } from "#services/marketing/types";

export const ATTIO_WAITLIST_LIST_ID = "884e9163-db5c-40ec-a2aa-13115e2236e2";

export const LOOPS_PRODUCT_UPDATES_LIST_ID = "cmpotonbm013l0jyl6vqj7zwv";
export const LOOPS_WAITLIST_LIST_ID = "cmposst3q3ksr0jyphc6de6f4";
export const LOOPS_WORKSPACE_UPDATES_LIST_ID = "cmpovxfa200h80jze579peg30";

export const MAILING_LISTS_TO_ID = {
  productUpdates: LOOPS_PRODUCT_UPDATES_LIST_ID,
  waitlist: LOOPS_WAITLIST_LIST_ID,
  workspaceUpdates: LOOPS_WORKSPACE_UPDATES_LIST_ID,
} as const;

/**
 * Single source of truth for each activation milestone: the set-once Loops
 * timestamp property and the celebration event fired the first time it is
 * reached.
 */
export const MILESTONES = {
  posted: { property: "firstPostAt", event: "userMadeFirstPost" },
  createdCircle: { property: "firstCircleCreatedAt", event: "userCreatedFirstCircle" },
  invitedMember: { property: "firstMemberInvitedAt", event: "userInvitedFirstMember" },
  sentDm: { property: "firstDmSentAt", event: "userSentFirstDm" },
  reply: { property: "firstReplyAt", event: "userCreatedFirstReply" },
  subreply: { property: "firstSubreplyAt", event: "userCreatedFirstSubreply" },
  postReaction: { property: "firstPostReactionAt", event: "userMadeFirstPostReaction" },
  commentReaction: {
    property: "firstCommentReactionAt",
    event: "userMadeFirstCommentReaction",
  },
  dmReaction: { property: "firstDmReactionAt", event: "userMadeFirstDmReaction" },
  inviteAccepted: { property: "firstInviteAcceptedAt", event: "userHadFirstInviteAccepted" },
  joinedCircle: { property: "firstCircleJoinedAt", event: "userJoinedFirstCircle" },
  providerConnected: {
    property: "firstProviderConnectedAt",
    event: "userConnectedFirstProvider",
  },
  connectorConnected: {
    property: "firstConnectorConnectedAt",
    event: "userConnectedFirstConnector",
  },
  firstAgentRun: { property: "firstAgentRunAt", event: "userRanFirstAgent" },
} as const satisfies Record<Milestone, { event: Event; property: keyof UserProperties }>;

export const USER_PROPERTY_KEYS = [
  "onboardingCompletedAt",
  "firstWorkspaceAt",
  "firstPostAt",
  "firstCircleCreatedAt",
  "firstMemberInvitedAt",
  "firstDmSentAt",
  "firstReplyAt",
  "firstSubreplyAt",
  "firstPostReactionAt",
  "firstCommentReactionAt",
  "firstDmReactionAt",
  "firstInviteAcceptedAt",
  "firstCircleJoinedAt",
  "firstProviderConnectedAt",
  "firstConnectorConnectedAt",
  "firstAgentRunAt",
  "trialEndsAt",
  "convertedAt",
  "churnedAt",
  "resubscribedAt",
  "isWorkspaceOwner",
  "isPaying",
  "plan",
  "usesWeb",
  "usesDesktop",
  "usesMobile",
] as const satisfies readonly (keyof UserProperties)[];
