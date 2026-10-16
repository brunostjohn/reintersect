import type { NodeAttrs } from "./storyTrees.ts";
import {
  ADA,
  ALAN,
  block,
  choice,
  choiceGroup,
  GRACE,
  KATHERINE,
  LINUS,
  tally,
} from "./storyTrees.ts";

const DEMO_CHOICES = [
  choice("monday", "Monday morning"),
  choice("wednesday", "Wednesday afternoon"),
  choice("friday", "Friday afternoon"),
];

export const pollTree = (attrs: NodeAttrs) =>
  block(
    "When should we run the team demo?",
    choiceGroup(
      {
        input: "slot",
        label: "When should we run the team demo?",
        appearance: "list",
        scope: "viewer",
        results: "host",
        clearable: true,
        ...attrs,
      },
      ...DEMO_CHOICES,
    ),
  );

export const POLL_TALLIES = [
  tally("slot", "monday", [ADA, ALAN, KATHERINE, LINUS]),
  tally("slot", "wednesday", [GRACE]),
];

export const RELEASE_GATE = block(
  "Release gate for web v2.4.0",
  choiceGroup(
    {
      input: "verdict",
      label: "Ship it?",
      appearance: "segmented",
      scope: "viewer",
      results: "host",
    },
    choice("go", "Go"),
    choice("hold", "Hold"),
    choice("nogo", "No go"),
  ),
);

export const GATE_TALLIES = [
  tally("verdict", "go", [ADA, GRACE]),
  tally("verdict", "nogo", [ALAN]),
];

export const LABEL_CHIPS = block(
  "Labels for issue #418",
  choiceGroup(
    {
      input: "labels",
      label: "Labels",
      appearance: "chips",
      scope: "shared",
      results: "none",
      multiple: true,
      value: ["bug", "checkout"],
      onChange: { ref: "a0" },
    },
    choice("bug", "bug"),
    choice("checkout", "checkout"),
    choice("regression", "regression"),
    choice("good-first-issue", "good first issue"),
    choice("needs-design", "needs design"),
  ),
);

export const INTEGRATION_RESULTS = block(
  "Survey results from Typeform",
  choiceGroup(
    {
      input: "rating",
      label: "How useful was the onboarding call?",
      appearance: "list",
      scope: "viewer",
      results: "integration",
    },
    choice("very", "Very useful", { count: 18 }),
    choice("somewhat", "Somewhat useful", { count: 8 }),
    choice("not", "Not useful", {
      count: 3,
      description: "Three people asked for a shorter call.",
    }),
  ),
);

export const LONG_CHOICES = block(
  "Which part of onboarding should we improve first?",
  choiceGroup(
    {
      input: "focus",
      label: "Which part of onboarding should we improve before the next team starts?",
      appearance: "list",
      scope: "viewer",
      results: "host",
      multiple: true,
    },
    choice(
      "context",
      "Finding the conversations and decisions that explain why the team is working on something",
    ),
    choice("invites", "Inviting teammates and helping them answer their first conversation"),
    choice("tools", "Connecting the tools the team already uses every day", {
      description: "GitHub, Linear and Google Calendar come up most often.",
    }),
  ),
);

export const SEGMENTED_TOO_MANY = block(
  "Pick the release train",
  choiceGroup(
    {
      input: "train",
      label: "Release train",
      appearance: "segmented",
      scope: "viewer",
      results: "none",
    },
    choice("mon", "Monday"),
    choice("tue", "Tuesday"),
    choice("wed", "Wednesday"),
    choice("thu", "Thursday"),
    choice("fri", "Friday"),
  ),
);

export const HUGE_COUNTS = block(
  "Survey results at scale",
  choiceGroup(
    {
      input: "answer",
      label: "Would you recommend us?",
      appearance: "segmented",
      scope: "viewer",
      results: "integration",
    },
    choice("yes", "Yes", { count: 9_007_199_254_740_991 }),
    choice("no", "No", { count: 1_204_332 }),
  ),
);
