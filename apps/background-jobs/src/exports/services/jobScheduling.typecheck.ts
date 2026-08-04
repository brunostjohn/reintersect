import type { BackgroundJobs } from "#exports/services/backgroundJobs";
import type { ScheduleJobArguments } from "#exports/services/jobScheduling";

const validArguments = [
  "send-verification-otp",
  { payload: { email: "person@example.com", otp: "123456" } },
] satisfies ScheduleJobArguments;

declare const schedule: BackgroundJobs;
declare const correlatedArguments:
  | readonly [
      "send-verification-otp",
      { readonly payload: { readonly email: string; readonly otp: string } },
    ]
  | readonly ["sync-post-to-meilisearch", { readonly payload: { readonly postId: string } }];
declare const independentJobId: "send-verification-otp" | "sync-post-to-meilisearch";
declare const independentPayload:
  | { readonly email: string; readonly otp: string }
  | { readonly postId: string };

const validEffect = schedule(...validArguments);
const validUnionEffect = schedule(...correlatedArguments);

// @ts-expect-error The selected job requires a postId payload.
const invalidEffect = schedule("sync-post-to-meilisearch", {
  payload: { email: "person@example.com", otp: "123456" },
});

// @ts-expect-error Independently widened unions do not preserve the job/payload correlation.
const invalidUnionEffect = schedule(independentJobId, { payload: independentPayload });

// @ts-expect-error The selected job requires an email and OTP payload.
const invalidArguments: ScheduleJobArguments = [
  "send-verification-otp",
  { payload: { postId: "post-1" } },
];

void invalidArguments;
void invalidEffect;
void invalidUnionEffect;
void validEffect;
void validUnionEffect;
