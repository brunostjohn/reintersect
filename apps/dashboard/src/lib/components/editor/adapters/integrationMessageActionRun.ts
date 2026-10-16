import type {
  IntegrationMessageActionRequest,
  IntegrationMessageActionResult,
} from "./integrationMessageActionContext";
import type { IntegrationMessageActionFailureReason } from "./integrationMessageActionToast";
import { Effect } from "effect";
import { AppInvocationsRPCClient, ReintersectClientRuntime } from "$lib/effect";
import { provideIntegrationMessageActionRunner } from "./integrationMessageActionContext";

const rejected = (reason: IntegrationMessageActionFailureReason) =>
  ({ outcome: { status: "failed", reason } }) satisfies IntegrationMessageActionResult;

const runIntegrationMessageAction = (request: IntegrationMessageActionRequest) =>
  Effect.gen(function* () {
    const client = yield* AppInvocationsRPCClient;

    return yield* client.RunAppMessageAction(request);
  }).pipe(
    Effect.catchTag("AppInvocationRejectedError", ({ reason }) => Effect.succeed(rejected(reason))),
    Effect.catchAll((error) =>
      Effect.logWarning("Running an app message action failed", { error }).pipe(
        Effect.as(rejected("failed")),
      ),
    ),
  );

export const provideIntegrationMessageActions = () =>
  provideIntegrationMessageActionRunner((request) =>
    ReintersectClientRuntime.runPromise(runIntegrationMessageAction(request)),
  );
