import { Effect } from "effect";
import { cancelActivityRequest } from "#activity/cancelRequests";
import { CancelActivityRequestsDefinition } from "#jobDefinitions/cancelActivityRequests";
import { implementJob } from "#lib/jobs/index";

export const CancelActivityRequests = implementJob(CancelActivityRequestsDefinition, {
  run: Effect.fn("CancelActivityRequestsJob.run")(function* ({ requestIdentity }) {
    yield* Effect.annotateCurrentSpan({ requestIdentity });
    yield* cancelActivityRequest(requestIdentity);
  }),
});
