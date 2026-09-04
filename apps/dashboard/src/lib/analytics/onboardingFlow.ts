import { Schema } from "effect";
import { browser } from "$app/environment";

export const ONBOARDING_FLOW_STORAGE_KEY = "reintersect::onboarding::flowId";

export const currentOnboardingFlowId = () => {
  if (!browser) return;

  try {
    const existing = sessionStorage.getItem(ONBOARDING_FLOW_STORAGE_KEY);
    return Schema.is(Schema.UUID)(existing) ? existing : undefined;
  } catch {
    return undefined;
  }
};

export const getOnboardingFlowId = () => {
  if (!browser) return;

  try {
    const existing = currentOnboardingFlowId();
    if (existing) return existing;

    const id = crypto.randomUUID();
    sessionStorage.setItem(ONBOARDING_FLOW_STORAGE_KEY, id);
    return id;
  } catch {
    return undefined;
  }
};

export const completeOnboardingFlow = () => {
  if (!browser) return;

  try {
    sessionStorage.removeItem(ONBOARDING_FLOW_STORAGE_KEY);
  } catch {
    return;
  }
};
