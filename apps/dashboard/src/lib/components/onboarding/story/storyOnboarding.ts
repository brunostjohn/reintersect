import type { OnboardingFlow, OnboardingStepSlug } from "$lib/components/onboarding/steps";
import type { PlaythroughScreen } from "$lib/story/flows/FlowPlaythroughPanel.svelte";
import { Match } from "effect";
import {
  CHAT_IMPORT_PROVIDERS,
  JOINER_STEPS,
  stepsForFlow,
} from "$lib/components/onboarding/steps";
import {
  ACME_ORG,
  type FlowSpeed,
  type FlowWorld,
  type FlowWorldOptions,
} from "$lib/story/fakeBackend";

export type OnboardingScenario = "founder" | "joiner";

export type OnboardingScreen = OnboardingStepSlug | "slack" | "join-offer" | "done";

export const scenarioWorld = (
  scenario: OnboardingScenario,
  speed: FlowSpeed = "realistic",
): FlowWorldOptions => ({
  speed,
  onboarding:
    scenario === "joiner"
      ? {
          email: "sam@acme.com",
          firstName: null,
          lastName: null,
          org: null,
          offer: {
            organizationId: ACME_ORG.id,
            name: ACME_ORG.name,
            logo: null,
            imageTransformedAt: null,
            memberCount: 24,
          },
        }
      : { email: "maya@acme.com", firstName: null, lastName: null, org: null, offer: null },
});

export const flowSteps = (world: FlowWorld, flow: OnboardingFlow) =>
  flow === "joiner"
    ? JOINER_STEPS
    : stepsForFlow("owner", {
        omitDomain: false,
        importProviders: CHAT_IMPORT_PROVIDERS,
        omitTeam: (world.slack.fields?.invitedCount ?? 0) > 0,
      });

export const ONBOARDING_SCREENS: Readonly<
  Record<OnboardingScenario, ReadonlyArray<PlaythroughScreen>>
> = {
  founder: [
    { value: "you", label: "You" },
    { value: "workspace", label: "Workspace" },
    { value: "domain", label: "Domain" },
    { value: "import", label: "Import" },
    { value: "slack", label: "Slack" },
    { value: "team", label: "People" },
    { value: "plan", label: "Plan" },
    { value: "tools", label: "Tools" },
    { value: "done", label: "You're in" },
  ],
  joiner: [
    { value: "you", label: "You" },
    { value: "join-offer", label: "Join offer" },
    { value: "plan", label: "Plan" },
    { value: "tools", label: "Tools" },
    { value: "done", label: "You're in" },
  ],
};

const NAMES: Readonly<Record<OnboardingScenario, readonly [string, string]>> = {
  founder: ["Maya", "Chen"],
  joiner: ["Sam", "Rivera"],
};

interface PrepareWorldOptions {
  readonly world: FlowWorld;
  readonly scenario: OnboardingScenario;
  readonly screen: OnboardingScreen;
}

export const prepareWorld = ({ world, scenario, screen }: PrepareWorldOptions) => {
  const { onboarding } = world;
  const named = screen !== "you";
  const [firstName, lastName] = NAMES[scenario];

  onboarding.reset();

  if (named) onboarding.user = { ...onboarding.user, firstName, lastName };
  if (named && screen !== "workspace" && screen !== "join-offer") {
    onboarding.org = { ...ACME_ORG };
    onboarding.offer = null;
  }
};

export const screenStep = (screen: OnboardingScreen) =>
  Match.value(screen).pipe(
    Match.when("slack", () => "import" as const),
    Match.whenOr("join-offer", "done", () => "you" as const),
    Match.orElse((step) => step),
  );

export const screenLabel = (scenario: OnboardingScenario, screen: OnboardingScreen) =>
  ONBOARDING_SCREENS[scenario].find((candidate) => candidate.value === screen)?.label ?? screen;
