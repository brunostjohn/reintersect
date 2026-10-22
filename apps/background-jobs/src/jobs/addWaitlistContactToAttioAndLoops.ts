import { MarketingService } from "@reintersect/effect/services";
import { Effect } from "effect";
import { AddWaitlistContactToAttioAndLoopsDefinition } from "#jobDefinitions/addWaitlistContactToAttioAndLoops";
import { implementJob, withExternalServiceResilience } from "#lib/jobs/index";

export const AddWaitlistContactToAttioAndLoops = implementJob(
  AddWaitlistContactToAttioAndLoopsDefinition,
  {
    run: Effect.fn("AddWaitlistContactToAttioAndLoops.run")(function* ({ email }) {
      const marketing = yield* MarketingService;

      yield* marketing
        .addToWaitlist(email)
        .pipe(withExternalServiceResilience("Failed to add waitlist contact to marketing", {}));
    }),
  },
);
