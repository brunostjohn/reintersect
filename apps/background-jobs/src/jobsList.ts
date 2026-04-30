import {
  AddCommentToMeilisearch,
  CreateAISummaryAndNotify,
  DeletedFileCleanup,
  PendingFileCleanup,
  RecomputeTopCommenters,
  ReindexPostInMeilisearch,
  RemoveNotifications,
  SendMagicLinkEmail,
  SendOrgInviteEmail,
  SendVerificationOTP,
  SendWaitlistEmail,
} from "./jobs";

export const jobs = [
  AddCommentToMeilisearch,
  CreateAISummaryAndNotify,
  DeletedFileCleanup,
  PendingFileCleanup,
  RecomputeTopCommenters,
  ReindexPostInMeilisearch,
  RemoveNotifications,
  SendVerificationOTP,
  SendOrgInviteEmail,
  SendWaitlistEmail,
  SendMagicLinkEmail,
] as const;

export type Jobs = (typeof jobs)[number];
export type JobLayers = Jobs["layer"];
export type JobIds = Jobs["id"];
