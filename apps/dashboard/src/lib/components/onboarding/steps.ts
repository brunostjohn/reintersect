import type { ChatImportProvider } from "$lib/components/chatImport/types";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option } from "effect";

export type OnboardingFlow = "owner" | "joiner";

export type OnboardingStepSlug =
  | "you"
  | "workspace"
  | "domain"
  | "import"
  | "team"
  | "tools"
  | "plan";

export type OnboardingStepPath = `/onboarding/${OnboardingStepSlug | ChatImportProvider}`;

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

export const IMPORT_PICKER_PATH = "/onboarding/import" as const satisfies OnboardingStepPath;

export const IMPORT_WIZARD_PATHS = {
  slack: "/onboarding/slack",
  discord: "/onboarding/discord",
} as const satisfies Record<ChatImportProvider, OnboardingStepPath>;

export const CHAT_IMPORT_PROVIDERS = [
  "slack",
  "discord",
] as const satisfies readonly ChatImportProvider[];

const trimTrailingSlash = (pathname: string) => pathname.replace(/\/+$/, "");

export const importStepPath = (providers: readonly ChatImportProvider[]) =>
  Array.head(providers).pipe(
    Option.filter(() => providers.length === 1),
    Option.match({
      onNone: () => IMPORT_PICKER_PATH,
      onSome: (provider) => IMPORT_WIZARD_PATHS[provider],
    }),
  );

export const importWizardAt = (pathname: string) =>
  Array.findFirst(
    CHAT_IMPORT_PROVIDERS,
    (provider) => IMPORT_WIZARD_PATHS[provider] === trimTrailingSlash(pathname),
  );

export const isImportPickerPath = (pathname: string) =>
  trimTrailingSlash(pathname) === IMPORT_PICKER_PATH;

const importStepPaths = (path: OnboardingStepPath) =>
  path === IMPORT_PICKER_PATH
    ? [
        IMPORT_PICKER_PATH,
        ...Array.map(CHAT_IMPORT_PROVIDERS, (provider) => IMPORT_WIZARD_PATHS[provider]),
      ]
    : [IMPORT_PICKER_PATH, path];

export const stepPaths = (step: OnboardingStep) =>
  step.slug === "import" ? importStepPaths(step.path) : [step.path];

const buildSteps = (
  definitions: readonly OnboardingStepDefinition[],
  importPath: OnboardingStepPath = IMPORT_PICKER_PATH,
) =>
  Array.map(definitions, (definition, index) => ({
    slug: definition.slug,
    index,
    path: definition.slug === "import" ? importPath : (`/onboarding/${definition.slug}` as const),
    required: definition.required === true,
    label: definition.label,
  }));

const OWNER_STEP_DEFINITIONS = [
  { slug: "you", label: m.onboarding_step_label_you(), required: true },
  { slug: "workspace", label: m.common_labels_workspace(), required: true },
  { slug: "domain", label: m.onboarding_step_label_domain() },
  { slug: "import", label: m.chat_import_picker_step_label() },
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
  readonly importProviders: readonly ChatImportProvider[];
  readonly omitTeam: boolean;
}

const ownerStepIncluded = (slug: OnboardingStepSlug, options: OwnerStepOptions) =>
  Match.value(slug).pipe(
    Match.when("import", () => options.importProviders.length > 0),
    Match.when("domain", () => !options.omitDomain),
    Match.when("team", () => !options.omitTeam),
    Match.orElse(() => true),
  );

export const stepsForFlow = (flow: OnboardingFlow, options: OwnerStepOptions) => {
  if (flow === "joiner") return JOINER_STEPS;

  const definitions = Array.filter(OWNER_STEP_DEFINITIONS, (step) =>
    ownerStepIncluded(step.slug, options),
  );
  const importPath = importStepPath(options.importProviders);

  return definitions.length === OWNER_STEP_DEFINITIONS.length && importPath === IMPORT_PICKER_PATH
    ? OWNER_STEPS
    : buildSteps(definitions, importPath);
};

export const optionalStepPaths = (steps: readonly OnboardingStep[]) =>
  Array.flatMap(steps, (step) => (step.required ? [] : stepPaths(step)));

export const stepAtPath = (steps: readonly OnboardingStep[], pathname: string) => {
  const normalized = trimTrailingSlash(pathname);

  return Array.findFirst(steps, (step) =>
    Array.some(stepPaths(step), (path) => path === normalized),
  );
};

export const nextStep = (steps: readonly OnboardingStep[], slug: OnboardingStepSlug) =>
  Array.findFirst(steps, (step) => step.slug === slug).pipe(
    Option.flatMap((step) => Array.get(steps, step.index + 1)),
  );

export const previousStep = (steps: readonly OnboardingStep[], slug: OnboardingStepSlug) =>
  Array.findFirst(steps, (step) => step.slug === slug).pipe(
    Option.flatMap((step) => Array.get(steps, step.index - 1)),
  );
