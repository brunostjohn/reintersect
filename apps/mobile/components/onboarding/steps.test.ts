/// <reference types="jest" />

import { importStepPath, onboardingSteps } from "./steps";

describe("onboarding import step", () => {
  it("includes the import step only when a provider is enabled", () => {
    expect(
      onboardingSteps({ flow: "owner", includeDomain: true, importProviders: ["discord"] }),
    ).toContain("import");
    expect(
      onboardingSteps({ flow: "owner", includeDomain: true, importProviders: [] }),
    ).not.toContain("import");
    expect(
      onboardingSteps({ flow: "joiner", includeDomain: true, importProviders: ["slack"] }),
    ).not.toContain("import");
  });

  it("links one provider to its wizard and several to the picker", () => {
    expect(importStepPath(["slack"])).toBe("/onboarding/slack");
    expect(importStepPath(["discord"])).toBe("/onboarding/discord");
    expect(importStepPath(["slack", "discord"])).toBe("/onboarding/import");
  });
});
