import { BackgroundJobs } from "@reintersect/background-jobs";
import {
  APP_DOMAIN_VERIFICATION_ATTEMPTS,
  APP_DOMAIN_VERIFICATION_BACKOFF,
} from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect } from "effect";

export const scheduleDomainVerification = Effect.fn("apps.scheduleDomainVerification")(function* (
  domainId: string,
) {
  const backgroundJobs = yield* BackgroundJobs;

  yield* backgroundJobs("verify-app-domain", {
    payload: { domainId },
    attempts: APP_DOMAIN_VERIFICATION_ATTEMPTS,
    backoff: APP_DOMAIN_VERIFICATION_BACKOFF,
  }).pipe(
    logAndIgnoreFailure({
      label: "Could not schedule app domain verification",
      context: { domainId },
    }),
  );
});
