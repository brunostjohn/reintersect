import type { AgentMdxTagMeta } from "./types";

export type ComparisonAttrs = Record<string, never>;

export const COMPARISON_META = {
  name: "Comparison",
  placement: "block",
  selfClosing: false,
  description: "Two or three Card children laid out side by side, stacking on narrow screens.",
  example:
    '<Comparison>\n<Card title="Notion" description="Fastest to adopt">\nBest docs, weakest API limits.\n</Card>\n<Card title="Linear" description="Best for engineering">\nStrong API, opinionated workflow.\n</Card>\n</Comparison>',
  whenToUse:
    "When the reader weighs a small number of options against each other. For many options or many criteria, a table compares more clearly.",
  propDescriptions: {},
} as const satisfies AgentMdxTagMeta<ComparisonAttrs>;

export type FaqAttrs = Record<string, never>;

export const FAQ_META = {
  name: "FAQ",
  placement: "block",
  selfClosing: false,
  description: "A bordered list of Details children, one collapsed question per entry.",
  example:
    '<FAQ>\n<Details title="Can I export archived circles?">\nYes — exports include them since the March release.\n</Details>\n<Details title="Who can see my drafts?">\nOnly you, until you post them.\n</Details>\n</FAQ>',
  whenToUse:
    "For a set of question-shaped items the reader scans and expands selectively. Three or more entries; fewer stand alone as Details.",
  propDescriptions: {},
} as const satisfies AgentMdxTagMeta<FaqAttrs>;

export interface CtaAttrs {
  title?: string;
}

export const CTA_META = {
  name: "CTA",
  placement: "block",
  selfClosing: false,
  description: "An emphasized closing card that pairs a short pitch with Button children.",
  example:
    '<CTA title="Ready to ship it?">\nThe branch is green and reviewed — one click deploys to staging.\n\n<Button href="https://ci.example.com/deploy/staging" label="Deploy to staging" />\n</CTA>',
  whenToUse:
    "At most once, at the end of a response whose clear outcome is one action. Skip it when a bare Button already carries the moment.",
  propDescriptions: {
    title: "Short imperative headline.",
  },
} as const satisfies AgentMdxTagMeta<CtaAttrs>;

export type WalkthroughAttrs = Record<string, never>;

export const WALKTHROUGH_META = {
  name: "Walkthrough",
  placement: "block",
  selfClosing: false,
  description:
    "A visual guide: numbered Step children where each step pairs its text with an Image.",
  example:
    '<Walkthrough>\n<Step title="Open the deploy panel">\nPress the rocket in the top bar.\n\n<Image src="https://images.example.com/deploy-1.png" alt="Deploy panel button" />\n</Step>\n<Step title="Pick the staging lane">\nStaging is preselected when checks are green.\n\n<Image src="https://images.example.com/deploy-2.png" alt="Lane picker" />\n</Step>\n</Walkthrough>',
  whenToUse:
    "For UI guidance where every step deserves a screenshot. Text-only sequences read better as plain Steps.",
  propDescriptions: {},
} as const satisfies AgentMdxTagMeta<WalkthroughAttrs>;
