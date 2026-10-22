import { AppDomainPendingError, verifyAppDomain } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { VerifyAppDomainDefinition } from "#jobDefinitions/verifyAppDomain";
import { implementJob } from "#lib/jobs/index";

export const VerifyAppDomain = implementJob(VerifyAppDomainDefinition, {
  run: Effect.fn("VerifyAppDomainJob.run")(function* ({ domainId }) {
    const checked = yield* verifyAppDomain(domainId);
    const pending = Option.exists(checked, ({ verifiedAt }) => verifiedAt === null);

    if (pending) return yield* new AppDomainPendingError({ domainId });
  }),
});
