import type { IntegrationMessageActionOutcome } from "./integrationMessageActionToast";
import { getContext, setContext } from "svelte";

export interface IntegrationMessageActionTarget {
  readonly kind: "post" | "comment" | "message";
  readonly id: string;
}

export interface IntegrationMessageActionRequest {
  readonly installId: string;
  readonly actionId: string;
  readonly target: IntegrationMessageActionTarget;
}

export interface IntegrationMessageActionResult {
  readonly invocationId?: string;
  readonly outcome?: IntegrationMessageActionOutcome;
}

export type RunIntegrationMessageAction = (
  request: IntegrationMessageActionRequest,
) => Promise<IntegrationMessageActionResult>;

const MESSAGE_ACTION_RUNNER_KEY: unique symbol = Symbol.for(
  "@reintersect/dashboard/integration-message-action-runner",
);

export const provideIntegrationMessageActionRunner = (run: RunIntegrationMessageAction) =>
  setContext(MESSAGE_ACTION_RUNNER_KEY, run);

export const useIntegrationMessageActionRunner = () =>
  getContext<RunIntegrationMessageAction | undefined>(MESSAGE_ACTION_RUNNER_KEY);
