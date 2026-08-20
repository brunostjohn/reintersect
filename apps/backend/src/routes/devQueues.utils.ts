import type { Job } from "bullmq";
import type { DevJobState } from "#devApi";
import { Option } from "effect";

export const REDACTED_JOB_IDS: ReadonlySet<string> = new Set([
  "send-magic-link-email",
  "send-verification-otp",
  "send-waitlist-invite-email",
]);

interface RedactJobDataOptions {
  jobId: string;
  data: unknown;
}

export const redactJobData = ({ jobId, data }: RedactJobDataOptions) => {
  if (!REDACTED_JOB_IDS.has(jobId)) return { data, redacted: false };
  if (typeof data !== "object" || data === null) {
    return { data: { redacted: true }, redacted: true };
  }

  return { data: { ...data, payload: { redacted: true } }, redacted: true };
};

export const normalizeCounts = (raw: Record<string, number>) => ({
  active: raw.active ?? 0,
  completed: raw.completed ?? 0,
  delayed: raw.delayed ?? 0,
  failed: raw.failed ?? 0,
  paused: raw.paused ?? 0,
  prioritized: raw.prioritized ?? 0,
  waiting: raw.waiting ?? 0,
  waitingChildren: raw["waiting-children"] ?? 0,
});

interface JobToSummaryOptions {
  job: Job;
  state: DevJobState;
}

export const jobToSummary = ({ job, state }: JobToSummaryOptions) => ({
  id: job.id ?? "",
  name: job.name,
  state,
  attemptsMade: job.attemptsMade,
  timestamp: job.timestamp,
  delay: job.delay,
  processedOn: Option.fromNullable(job.processedOn),
  finishedOn: Option.fromNullable(job.finishedOn),
  failedReason: Option.fromNullable(job.failedReason).pipe(
    Option.filter((reason) => reason.length > 0),
  ),
});
