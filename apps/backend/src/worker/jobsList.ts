import { createAISummaryAndNotifyJob, addCommentToMeilisearchJob } from "@/worker/jobs";

export const jobs = [createAISummaryAndNotifyJob, addCommentToMeilisearchJob] as const;
