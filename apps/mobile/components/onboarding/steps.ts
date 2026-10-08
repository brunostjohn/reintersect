import type { ChatArchiveProvider } from "@/components/chatArchive/types";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";

export type OnboardingFlow = "owner" | "joiner";

export type OnboardingStepSlug =
  | "you"
  | "workspace"
  | "domain"
  | "import"
  | "team"
  | "plan"
  | "tools";

export type SetupStepSlug = Exclude<OnboardingStepSlug, "you" | "workspace">;

export interface OnboardingStepsOptions {
  readonly flow: OnboardingFlow;
  readonly includeDomain: boolean;
  readonly importProviders: readonly ChatArchiveProvider[];
}

const OWNER_STEPS: readonly OnboardingStepSlug[] = [
  "you",
  "workspace",
  "domain",
  "import",
  "team",
  "plan",
  "tools",
];

const JOINER_STEPS: readonly OnboardingStepSlug[] = ["you", "plan", "tools"];

export const onboardingSteps = ({
  flow,
  includeDomain,
  importProviders,
}: OnboardingStepsOptions) =>
  flow === "joiner"
    ? JOINER_STEPS
    : Array.filter(
        OWNER_STEPS,
        (slug) =>
          (slug !== "domain" || includeDomain) && (slug !== "import" || importProviders.length > 0),
      );

const IMPORT_PICKER_PATH = "/onboarding/import";

const IMPORT_WIZARD_PATHS: Record<ChatArchiveProvider, string> = {
  discord: "/onboarding/discord",
  slack: "/onboarding/slack",
};

export const importStepPath = (providers: readonly ChatArchiveProvider[]) => {
  const [only] = providers;

  return only !== undefined && providers.length === 1
    ? IMPORT_WIZARD_PATHS[only]
    : IMPORT_PICKER_PATH;
};

export const importWizardPath = (provider: ChatArchiveProvider) => IMPORT_WIZARD_PATHS[provider];

export const isSetupStep = (slug: OnboardingStepSlug): slug is SetupStepSlug =>
  slug !== "you" && slug !== "workspace";

export const resolveOnboardingFlow = (role: string | undefined): OnboardingFlow =>
  role === undefined || role === "owner" ? "owner" : "joiner";

export const onboardingStepLabel = (slug: OnboardingStepSlug) => {
  const labels: Record<OnboardingStepSlug, () => string> = {
    domain: m.onboarding_step_label_domain,
    plan: m.onboarding_step_label_plan,
    import: m.chat_import_picker_step_label,
    team: m.common_labels_people,
    tools: m.onboarding_step_label_tools,
    workspace: m.common_labels_workspace,
    you: m.onboarding_step_label_you,
  };
  return labels[slug]();
};
