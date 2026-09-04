import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  JOINER_STEPS,
  nextStep,
  OWNER_STEPS,
  optionalStepPaths,
  previousStep,
  resolveOnboardingFlow,
  stepAtPath,
  stepsForFlow,
} from "$lib/components/onboarding/steps";

describe("step tables", () => {
  it("orders the owner flow and derives an index from the position", () => {
    expect(OWNER_STEPS.map((step) => [step.index, step.slug, step.path, step.label])).toEqual([
      [0, "you", "/onboarding/you", "You"],
      [1, "workspace", "/onboarding/workspace", "Workspace"],
      [2, "domain", "/onboarding/domain", "Domain"],
      [3, "team", "/onboarding/team", "People"],
      [4, "tools", "/onboarding/tools", "Tools"],
      [5, "plan", "/onboarding/plan", "Plan"],
    ]);
  });

  it("orders the joiner flow and derives an index from the position", () => {
    expect(JOINER_STEPS.map((step) => [step.index, step.slug, step.path, step.label])).toEqual([
      [0, "you", "/onboarding/you", "You"],
      [1, "plan", "/onboarding/plan", "Plan"],
      [2, "tools", "/onboarding/tools", "Tools"],
    ]);
  });

  it("marks only the identity and workspace steps as required", () => {
    expect(OWNER_STEPS.filter((step) => step.required).map((step) => step.slug)).toEqual([
      "you",
      "workspace",
    ]);
    expect(JOINER_STEPS.filter((step) => step.required).map((step) => step.slug)).toEqual(["you"]);
  });
});

describe("resolveOnboardingFlow", () => {
  it("treats a missing member and an owner as the owner flow", () => {
    expect(resolveOnboardingFlow(undefined)).toBe("owner");
    expect(resolveOnboardingFlow("owner")).toBe("owner");
  });

  it("treats admins and members as the joiner flow", () => {
    expect(resolveOnboardingFlow("admin")).toBe("joiner");
    expect(resolveOnboardingFlow("member")).toBe("joiner");
  });
});

describe("stepsForFlow", () => {
  it("returns the table that belongs to the flow", () => {
    expect(stepsForFlow("owner")).toBe(OWNER_STEPS);
    expect(stepsForFlow("joiner")).toBe(JOINER_STEPS);
  });

  it("omits and reindexes the domain step for a public email owner", () => {
    expect(stepsForFlow("owner", true).map((step) => [step.index, step.slug])).toEqual([
      [0, "you"],
      [1, "workspace"],
      [2, "team"],
      [3, "tools"],
      [4, "plan"],
    ]);
  });
});

describe("optionalStepPaths", () => {
  it("lists every skippable owner step", () => {
    expect(optionalStepPaths(OWNER_STEPS)).toEqual([
      "/onboarding/domain",
      "/onboarding/team",
      "/onboarding/tools",
      "/onboarding/plan",
    ]);
  });

  it("lists every skippable joiner step", () => {
    expect(optionalStepPaths(JOINER_STEPS)).toEqual(["/onboarding/plan", "/onboarding/tools"]);
  });
});

describe("stepAtPath", () => {
  it("matches an exact pathname", () => {
    expect(stepAtPath(OWNER_STEPS, "/onboarding/team")).toEqual(Option.some(OWNER_STEPS[3]));
  });

  it("ignores a trailing slash", () => {
    expect(stepAtPath(JOINER_STEPS, "/onboarding/plan/")).toEqual(Option.some(JOINER_STEPS[1]));
  });

  it("misses a pathname outside the flow", () => {
    expect(stepAtPath(JOINER_STEPS, "/onboarding/domain")).toEqual(Option.none());
    expect(stepAtPath(OWNER_STEPS, "/onboarding")).toEqual(Option.none());
    expect(stepAtPath(OWNER_STEPS, "/circles/general")).toEqual(Option.none());
  });
});

describe("nextStep", () => {
  it("walks forward through the flow", () => {
    expect(nextStep(OWNER_STEPS, "you")).toEqual(Option.some(OWNER_STEPS[1]));
    expect(nextStep(JOINER_STEPS, "you")).toEqual(Option.some(JOINER_STEPS[1]));
  });

  it("stops at the last step", () => {
    expect(nextStep(OWNER_STEPS, "plan")).toEqual(Option.none());
    expect(nextStep(JOINER_STEPS, "tools")).toEqual(Option.none());
  });

  it("returns none for a slug outside the flow", () => {
    expect(nextStep(JOINER_STEPS, "workspace")).toEqual(Option.none());
  });
});

describe("previousStep", () => {
  it("walks backward through the flow", () => {
    expect(previousStep(OWNER_STEPS, "plan")).toEqual(Option.some(OWNER_STEPS[4]));
    expect(previousStep(JOINER_STEPS, "tools")).toEqual(Option.some(JOINER_STEPS[1]));
  });

  it("stops at the first step", () => {
    expect(previousStep(OWNER_STEPS, "you")).toEqual(Option.none());
    expect(previousStep(JOINER_STEPS, "you")).toEqual(Option.none());
  });

  it("returns none for a slug outside the flow", () => {
    expect(previousStep(JOINER_STEPS, "team")).toEqual(Option.none());
  });
});
