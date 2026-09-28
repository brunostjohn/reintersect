import { m } from "@reintersect/copy/messages";
import { Array, Match, Option } from "effect";

export type OnboardingFlow = "owner" | "joiner";

export type OnboardingStepSlug =
  | "you"
  | "workspace"
  | "domain"
  | "slack"
  | "team"
  | "tools"
  | "plan";

export type OnboardingStepPath = `/onboarding/${OnboardingStepSlug}`;

export type OnboardingMemberRole = "owner" | "admin" | "member";

export interface OnboardingStep {
  readonly slug: OnboardingStepSlug;
  readonly index: number;
  readonly path: OnboardingStepPath;
  readonly required: boolean;
  readonly label: string;
}

interface OnboardingStepDefinition {
  readonly slug: OnboardingStepSlug;
  readonly label: string;
  readonly required?: boolean;
}

const buildSteps = (definitions: readonly OnboardingStepDefinition[]) =>
  Array.map(definitions, (definition, index) => ({
    slug: definition.slug,
    index,
    path: `/onboarding/${definition.slug}` as const,
    required: definition.required === true,
    label: definition.label,
  }));

const OWNER_STEP_DEFINITIONS = [
  { slug: "you", label: m.onboarding_step_label_you(), required: true },
  { slug: "workspace", label: m.common_labels_workspace(), required: true },
  { slug: "domain", label: m.onboarding_step_label_domain() },
  { slug: "slack", label: m.onboarding_step_label_slack() },
  { slug: "team", label: m.common_labels_people() },
  { slug: "plan", label: m.onboarding_step_label_plan() },
  { slug: "tools", label: m.onboarding_step_label_tools() },
] as const satisfies readonly OnboardingStepDefinition[];

export const OWNER_STEPS: readonly OnboardingStep[] = buildSteps(OWNER_STEP_DEFINITIONS);

export const JOINER_STEPS: readonly OnboardingStep[] = buildSteps([
  { slug: "you", label: m.onboarding_step_label_you(), required: true },
  { slug: "plan", label: m.onboarding_step_label_plan() },
  { slug: "tools", label: m.onboarding_step_label_tools() },
]);

export const resolveOnboardingFlow = (role: OnboardingMemberRole | undefined): OnboardingFlow =>
  role === undefined || role === "owner" ? "owner" : "joiner";

export interface OwnerStepOptions {
  readonly omitDomain: boolean;
  readonly includeSlack: boolean;
  readonly omitTeam: boolean;
}

const ownerStepIncluded = (slug: OnboardingStepSlug, options: OwnerStepOptions) =>
  Match.value(slug).pipe(
    Match.when("slack", () => options.includeSlack),
    Match.when("domain", () => !options.omitDomain),
    Match.when("team", () => !options.omitTeam),
    Match.orElse(() => true),
  );

export const stepsForFlow = (flow: OnboardingFlow, options: OwnerStepOptions) => {
  if (flow === "joiner") return JOINER_STEPS;

  const definitions = Array.filter(OWNER_STEP_DEFINITIONS, (step) =>
    ownerStepIncluded(step.slug, options),
  );

  return definitions.length === OWNER_STEP_DEFINITIONS.length
    ? OWNER_STEPS
    : buildSteps(definitions);
};

export const optionalStepPaths = (steps: readonly OnboardingStep[]) =>
  Array.filterMap(steps, (step) =>
    step.required ? Option.none<OnboardingStepPath>() : Option.some(step.path),
  );

export const stepAtPath = (steps: readonly OnboardingStep[], pathname: string) => {
  const normalized = pathname.replace(/\/+$/, "");

  return Array.findFirst(steps, (step) => step.path === normalized);
};

export const nextStep = (steps: readonly OnboardingStep[], slug: OnboardingStepSlug) =>
  Array.findFirst(steps, (step) => step.slug === slug).pipe(
    Option.flatMap((step) => Array.get(steps, step.index + 1)),
  );

export const previousStep = (steps: readonly OnboardingStep[], slug: OnboardingStepSlug) =>
  Array.findFirst(steps, (step) => step.slug === slug).pipe(
    Option.flatMap((step) => Array.get(steps, step.index - 1)),
  );
