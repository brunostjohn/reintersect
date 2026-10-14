import { Duration } from "effect";
import { makeModelRetrySchedule, withModelRetry } from "#ai/modelResilience";

export const withStructuringModelRetry = withModelRetry(
  makeModelRetrySchedule({
    base: Duration.seconds(1),
    delayCap: Duration.seconds(8),
    totalBudget: Duration.seconds(45),
  }),
);
