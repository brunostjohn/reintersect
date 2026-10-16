import { AppDomainPendingError, verifyAppDomain } from "@reintersect/effect/services";
import { Effect, Option, Schema } from "effect";
import { createJob } from "#lib/jobs/index";

export const VerifyAppDomain = createJob({
  id: "verify-app-domain",
  payload: Schema.Struct({ domainId: Schema.String }),
  run: Effect.fn("VerifyAppDomainJob.run")(function* ({ domainId }) {
    const checked = yield* verifyAppDomain(domainId);
    const pending = Option.exists(checked, ({ verifiedAt }) => verifiedAt === null);

    if (pending) return yield* new AppDomainPendingError({ domainId });
  }),
});
