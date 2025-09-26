import { createAISummaryAndNotifyJob } from "@/worker/jobs";
import { createNotificationJob } from "@/worker/jobs/createNotification";

export const jobs = [createAISummaryAndNotifyJob, createNotificationJob] as const;
