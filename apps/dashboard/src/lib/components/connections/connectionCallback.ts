import type { IntegrationCallbackReason } from "@reintersect/backend/schema";
import { m } from "@reintersect/copy/messages";
import { integrationLabelForSlug } from "@reintersect/effect/schema";
import { Option } from "effect";

const CALLBACK_FAILURE_MESSAGES: Record<IntegrationCallbackReason, string> = {
  "unknown-integration": m.connections_callback_unknown_integration(),
  "integration-not-configured": m.connections_callback_integration_not_configured(),
  "integration-rejected": m.connections_callback_integration_rejected(),
  "integration-state-mismatch": m.connections_callback_integration_state_mismatch(),
  "integration-session-expired": m.connections_callback_integration_session_expired(),
  "integration-unavailable": m.connections_callback_integration_unavailable(),
  "github-install-requested": m.connections_callback_github_install_requested(),
  "github-install-unverified": m.connections_callback_github_install_unverified(),
};

export const connectionLabelForSlug = (slug: string) =>
  Option.getOrElse(integrationLabelForSlug(slug), () => slug);

export const callbackFailureMessage = (reason: string, provider: string | null) => {
  const message =
    CALLBACK_FAILURE_MESSAGES[reason as IntegrationCallbackReason] ??
    m.connections_callback_failed();

  return provider === null
    ? message
    : m.connections_callback_failure_with_provider({
        provider: connectionLabelForSlug(provider),
        message,
      });
};
