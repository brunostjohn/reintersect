import { Array, HashSet, pipe } from "effect";
import {
  AddWaitlistContactToAttioAndLoops,
  ComposePostDecision,
  CreateAISummaryAndNotify,
  CreateCommentNotifications,
  DeletedFileCleanup,
  DeleteExpiredNotifications,
  ExtractPostDecision,
  GatherPostDecision,
  OnboardUserInMarketing,
  PendingFileCleanup,
  QueuePushNotificationDismissals,
  RecomputeTopCommenters,
  RecordTrialStatusInMarketing,
  RecordUserAcceptedInviteInMarketing,
  RecordUserActivationInMarketing,
  RecordUserConvertedInMarketing,
  RecordUserCreatedWorkspaceInMarketing,
  RecordUserSignupInMarketing,
  ReindexCirclesInMeilisearch,
  ReindexCommentsInMeilisearch,
  ReindexDecisionsInMeilisearch,
  ReindexMembersInMeilisearch,
  ReindexPostsInMeilisearch,
  RemoveCommentSubtreeArtifacts,
  RemoveNotifications,
  RunGeneration,
  SendMagicLinkEmail,
  SendOrgInviteEmail,
  SendVerificationOTP,
  SendWaitlistEmail,
  SyncCircleToMeilisearch,
  SyncCommentToMeilisearch,
  SyncOrganizationSubscriptionSeats,
  SyncOrgMarketingProperties,
  SyncPostDecisionToMeilisearch,
  SyncPostToMeilisearch,
  SyncUserMembersToMeilisearch,
} from "./jobs";

export const decisionJobs = [ComposePostDecision, ExtractPostDecision, GatherPostDecision] as const;

const decisionJobIds = pipe(
  decisionJobs,
  Array.map(({ id }) => id),
  HashSet.fromIterable,
);

export const jobs = [
  AddWaitlistContactToAttioAndLoops,
  CreateAISummaryAndNotify,
  CreateCommentNotifications,
  ComposePostDecision,
  DeleteExpiredNotifications,
  ExtractPostDecision,
  GatherPostDecision,
  DeletedFileCleanup,
  OnboardUserInMarketing,
  PendingFileCleanup,
  QueuePushNotificationDismissals,
  ReindexCirclesInMeilisearch,
  ReindexCommentsInMeilisearch,
  ReindexDecisionsInMeilisearch,
  ReindexMembersInMeilisearch,
  ReindexPostsInMeilisearch,
  RecomputeTopCommenters,
  RemoveCommentSubtreeArtifacts,
  SyncCircleToMeilisearch,
  SyncCommentToMeilisearch,
  SyncPostDecisionToMeilisearch,
  SyncPostToMeilisearch,
  SyncUserMembersToMeilisearch,
  RecordTrialStatusInMarketing,
  RecordUserAcceptedInviteInMarketing,
  RecordUserActivationInMarketing,
  RecordUserConvertedInMarketing,
  RecordUserCreatedWorkspaceInMarketing,
  RecordUserSignupInMarketing,
  RemoveNotifications,
  RunGeneration,
  SendMagicLinkEmail,
  SendOrgInviteEmail,
  SendVerificationOTP,
  SendWaitlistEmail,
  SyncOrganizationSubscriptionSeats,
  SyncOrgMarketingProperties,
] as const;

export const jobsToConsume = (decisionProcessingEnabled: boolean) =>
  pipe(
    jobs,
    Array.filter(({ id }) => decisionProcessingEnabled || !HashSet.has(decisionJobIds, id)),
  );

export type Jobs = (typeof jobs)[number];
export type JobLayers = Jobs["layer"];
export type JobIds = Jobs["id"];
