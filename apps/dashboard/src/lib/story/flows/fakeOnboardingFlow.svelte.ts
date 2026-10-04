import type {
  OnboardingFlow,
  OnboardingStep,
  OnboardingStepSlug,
} from "$lib/components/onboarding/steps";
import { Array, Option } from "effect";
import { setContext } from "svelte";
import { CHAT_IMPORT_PROVIDERS, nextStep, previousStep } from "$lib/components/onboarding/steps";

const ONBOARDING_FLOW_CTX_KEY = "onboardingFlow";

export interface FakeOnboardingFlowOptions {
  readonly slug: OnboardingStepSlug;
  readonly steps: () => readonly OnboardingStep[];
  readonly flow?: () => OnboardingFlow;
  readonly fromSettings?: boolean;
  readonly hasMember: () => boolean;
  readonly onFinish: () => void;
  readonly onFinishLater?: () => void;
}

export class FakeOnboardingFlow {
  slug = $state<OnboardingStepSlug>("you");

  readonly #options: FakeOnboardingFlowOptions;
  readonly #steps: readonly OnboardingStep[];
  readonly #current: Option.Option<OnboardingStep>;

  constructor(options: FakeOnboardingFlowOptions) {
    this.#options = options;
    this.slug = options.slug;
    this.#steps = $derived(options.steps());
    this.#current = $derived(Array.findFirst(this.#steps, (step) => step.slug === this.slug));
  }

  get steps() {
    return this.#steps;
  }

  get current() {
    return this.#current;
  }

  get index() {
    return Option.match(this.#current, { onNone: () => 0, onSome: (step) => step.index });
  }

  get isFirst() {
    return this.index === 0;
  }

  get isLast() {
    return this.index === this.#steps.length - 1;
  }

  get flow() {
    return this.#options.flow?.() ?? "owner";
  }

  get fromSettings() {
    return this.#options.fromSettings === true;
  }

  get hasMember() {
    return this.#options.hasMember();
  }

  get canGoBack() {
    return Option.isSome(this.#backStep());
  }

  get canFinishLater() {
    return !this.fromSettings && this.hasMember;
  }

  readonly canAdvance = true;
  readonly roleKnown = true;
  readonly awaitingRole = false;
  readonly includeSlack = true;
  readonly includeDiscord = true;
  readonly importProviders = CHAT_IMPORT_PROVIDERS;
  readonly importSettled = true;
  readonly finishPath = "/";
  readonly redirectTarget = Option.none<string>();

  #backStep = () =>
    this.fromSettings
      ? Option.none<OnboardingStep>()
      : previousStep(this.#steps, this.slug).pipe(Option.filter((step) => !step.required));

  goTo = (slug: OnboardingStepSlug) => {
    this.slug = slug;
  };

  continue = () => {
    const next = this.fromSettings
      ? Option.none<OnboardingStep>()
      : nextStep(this.#steps, this.slug);

    Option.match(next, {
      onNone: () => this.#options.onFinish(),
      onSome: (step) => this.goTo(step.slug),
    });

    return Promise.resolve();
  };

  skip = () => this.continue();

  back = () => Option.map(this.#backStep(), (step) => this.goTo(step.slug));

  finishLater = () => (this.#options.onFinishLater ?? this.#options.onFinish)();

  viewed = () => undefined;

  syncRole = () => undefined;

  syncLandingPath = () => undefined;

  syncChatImport = () => undefined;
}

export const provideFakeOnboardingFlow = (flow: FakeOnboardingFlow) =>
  setContext(ONBOARDING_FLOW_CTX_KEY, flow);
