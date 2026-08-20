import type { IntegrationCallbackReason } from "@reintersect/backend/schema";
import { integrationLabelForSlug } from "@reintersect/effect/schema";
import { Option } from "effect";

const CALLBACK_FAILURE_MESSAGES: Record<IntegrationCallbackReason, string> = {
  "unknown-integration": "That app is not one we can connect.",
  "integration-not-configured": "That app is not configured on this environment yet.",
  "integration-rejected": "The authorization was declined. Please try again.",
  "integration-state-mismatch": "We could not verify that authorization. Please start again.",
  "integration-session-expired": "That authorization window expired. Please try again.",
  "integration-unavailable": "We could not reach that app. Please try again shortly.",
  "github-install-requested":
    "The GitHub App install is waiting for an organization owner to approve it.",
  "github-install-unverified":
    "We could not confirm the GitHub App install. Please try installing it again.",
};

export const connectionLabelForSlug = (slug: string) =>
  Option.getOrElse(integrationLabelForSlug(slug), () => slug);

export const callbackFailureMessage = (reason: string, provider: string | null) => {
  const message =
    CALLBACK_FAILURE_MESSAGES[reason as IntegrationCallbackReason] ??
    "That connection did not complete.";

  return provider === null ? message : `${connectionLabelForSlug(provider)}: ${message}`;
};
