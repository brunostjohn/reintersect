import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  completeOnboardingFlow,
  currentOnboardingFlowId,
  getOnboardingFlowId,
  ONBOARDING_FLOW_STORAGE_KEY,
} from "./onboardingFlow";

vi.mock("$app/environment", () => ({ browser: true }));

beforeEach(() => sessionStorage.clear());

describe("onboarding attempt correlation", () => {
  it("survives authentication and page remounts until completion", () => {
    const anonymousId = getOnboardingFlowId();
    expect(anonymousId).toEqual(expect.any(String));
    expect(sessionStorage.getItem(ONBOARDING_FLOW_STORAGE_KEY)).toBe(anonymousId);
    expect(getOnboardingFlowId()).toBe(anonymousId);
    completeOnboardingFlow();
    expect(getOnboardingFlowId()).not.toBe(anonymousId);
  });

  it("does not block onboarding when browser storage is unavailable", () => {
    vi.stubGlobal("sessionStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
    });
    expect(getOnboardingFlowId()).toBeUndefined();
    vi.unstubAllGlobals();
  });
});

it("reads auth correlation without creating or restarting an onboarding attempt", () => {
  expect(currentOnboardingFlowId()).toBeUndefined();
  expect(sessionStorage.getItem(ONBOARDING_FLOW_STORAGE_KEY)).toBeNull();
  const started = getOnboardingFlowId();
  expect(currentOnboardingFlowId()).toBe(started);
  completeOnboardingFlow();
  expect(currentOnboardingFlowId()).toBeUndefined();
  expect(sessionStorage.getItem(ONBOARDING_FLOW_STORAGE_KEY)).toBeNull();
});
