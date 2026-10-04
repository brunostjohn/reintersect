import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  importStepPath,
  importWizardAt,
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
      [3, "import", "/onboarding/import", "Import"],
      [4, "team", "/onboarding/team", "People"],
      [5, "plan", "/onboarding/plan", "Plan"],
      [6, "tools", "/onboarding/tools", "Tools"],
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

const EVERY_OWNER_STEP = {
  omitDomain: false,
  importProviders: ["slack", "discord"],
  omitTeam: false,
} as const;

describe("stepsForFlow", () => {
  it("returns the table that belongs to the flow", () => {
    expect(stepsForFlow("owner", EVERY_OWNER_STEP)).toBe(OWNER_STEPS);
    expect(stepsForFlow("joiner", EVERY_OWNER_STEP)).toBe(JOINER_STEPS);
  });

  it("omits and reindexes the domain step for a public email owner", () => {
    expect(
      stepsForFlow("owner", { ...EVERY_OWNER_STEP, omitDomain: true }).map((step) => [
        step.index,
        step.slug,
      ]),
    ).toEqual([
      [0, "you"],
      [1, "workspace"],
      [2, "import"],
      [3, "team"],
      [4, "plan"],
      [5, "tools"],
    ]);
  });

  it("omits the import step while neither import is available", () => {
    expect(
      stepsForFlow("owner", { ...EVERY_OWNER_STEP, importProviders: [] }).map((step) => [
        step.index,
        step.slug,
      ]),
    ).toEqual([
      [0, "you"],
      [1, "workspace"],
      [2, "domain"],
      [3, "team"],
      [4, "plan"],
      [5, "tools"],
    ]);
  });

  it("omits the team step once the import invited people", () => {
    expect(
      stepsForFlow("owner", { ...EVERY_OWNER_STEP, omitDomain: true, omitTeam: true }).map(
        (step) => step.slug,
      ),
    ).toEqual(["you", "workspace", "import", "plan", "tools"]);
  });

  it.each([
    { importProviders: ["slack"], path: "/onboarding/slack" },
    { importProviders: ["discord"], path: "/onboarding/discord" },
    { importProviders: ["slack", "discord"], path: "/onboarding/import" },
  ] as const)(
    "points the import step at $path for $importProviders",
    ({ importProviders, path }) => {
      const importStep = stepsForFlow("owner", { ...EVERY_OWNER_STEP, importProviders }).find(
        (step) => step.slug === "import",
      );

      expect(importStep?.path).toBe(path);
      expect(importStepPath(importProviders)).toBe(path);
    },
  );

  it("keeps the joiner table whatever the owner options say", () => {
    expect(stepsForFlow("joiner", { omitDomain: true, importProviders: [], omitTeam: true })).toBe(
      JOINER_STEPS,
    );
  });
});

describe("optionalStepPaths", () => {
  it("lists every skippable owner step", () => {
    expect(optionalStepPaths(OWNER_STEPS)).toEqual([
      "/onboarding/domain",
      "/onboarding/import",
      "/onboarding/slack",
      "/onboarding/discord",
      "/onboarding/team",
      "/onboarding/plan",
      "/onboarding/tools",
    ]);
  });

  it("lists every skippable joiner step", () => {
    expect(optionalStepPaths(JOINER_STEPS)).toEqual(["/onboarding/plan", "/onboarding/tools"]);
  });
});

describe("stepAtPath", () => {
  it("matches an exact pathname", () => {
    expect(stepAtPath(OWNER_STEPS, "/onboarding/team")).toEqual(Option.some(OWNER_STEPS[4]));
  });

  it("ignores a trailing slash", () => {
    expect(stepAtPath(JOINER_STEPS, "/onboarding/plan/")).toEqual(Option.some(JOINER_STEPS[1]));
  });

  it("matches the picker and both wizards to the import step", () => {
    for (const path of ["/onboarding/import", "/onboarding/slack", "/onboarding/discord/"]) {
      expect(stepAtPath(OWNER_STEPS, path)).toEqual(Option.some(OWNER_STEPS[3]));
    }
  });

  it("matches only the picker and the available wizard to a single-provider import step", () => {
    const slackOnly = stepsForFlow("owner", { ...EVERY_OWNER_STEP, importProviders: ["slack"] });

    expect(stepAtPath(slackOnly, "/onboarding/import")).toEqual(Option.some(slackOnly[3]));
    expect(stepAtPath(slackOnly, "/onboarding/slack")).toEqual(Option.some(slackOnly[3]));
    expect(stepAtPath(slackOnly, "/onboarding/discord")).toEqual(Option.none());
  });

  it("misses a pathname outside the flow", () => {
    expect(stepAtPath(JOINER_STEPS, "/onboarding/domain")).toEqual(Option.none());
    expect(stepAtPath(OWNER_STEPS, "/onboarding")).toEqual(Option.none());
    expect(stepAtPath(OWNER_STEPS, "/circles/general")).toEqual(Option.none());
  });
});

describe("importWizardAt", () => {
  it("names the wizard a pathname opens", () => {
    expect(importWizardAt("/onboarding/slack")).toEqual(Option.some("slack"));
    expect(importWizardAt("/onboarding/discord/")).toEqual(Option.some("discord"));
  });

  it("misses the picker and other steps", () => {
    expect(importWizardAt("/onboarding/import")).toEqual(Option.none());
    expect(importWizardAt("/onboarding/team")).toEqual(Option.none());
  });
});

describe("nextStep", () => {
  it("walks forward through the flow", () => {
    expect(nextStep(OWNER_STEPS, "you")).toEqual(Option.some(OWNER_STEPS[1]));
    expect(nextStep(JOINER_STEPS, "you")).toEqual(Option.some(JOINER_STEPS[1]));
  });

  it("stops at the last step", () => {
    expect(nextStep(OWNER_STEPS, "tools")).toEqual(Option.none());
    expect(nextStep(JOINER_STEPS, "tools")).toEqual(Option.none());
  });

  it("returns none for a slug outside the flow", () => {
    expect(nextStep(JOINER_STEPS, "workspace")).toEqual(Option.none());
  });
});

describe("previousStep", () => {
  it("walks backward through the flow", () => {
    expect(previousStep(OWNER_STEPS, "tools")).toEqual(Option.some(OWNER_STEPS[5]));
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
