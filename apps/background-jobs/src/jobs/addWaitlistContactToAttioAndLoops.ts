import { MarketingService } from "@reintersect/effect/services";
import { Effect, Schema } from "effect";
import { createJob, withExternalServiceResilience } from "@/lib/jobs";

export const AddWaitlistContactToAttioAndLoops = createJob({
  id: "add-waitlist-contact-to-attio-and-loops",
  payload: Schema.Struct({
    email: Schema.String,
  }),
  run: Effect.fn("AddWaitlistContactToAttioAndLoops.run")(function* ({ email }) {
    const marketing = yield* MarketingService;

    yield* marketing
      .addToWaitlist(email)
      .pipe(
        withExternalServiceResilience("Failed to add waitlist contact to marketing", { email }),
      );
  }),
});
