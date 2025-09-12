import { createAISummaryAndNotifyJob } from "@/worker/jobs";

export const jobs = [createAISummaryAndNotifyJob] as const;
