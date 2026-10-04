import type { OnboardingMemberRole, OnboardingStepSlug } from "./steps";
import { useTimeout } from "@reintersect/ui";
import { Array, Duration, Match, Option } from "effect";
import { getContext, setContext } from "svelte";
import { goto } from "$app/navigation";
import { resolve } from "$app/paths";
import { page } from "$app/state";
import { analytics } from "$lib/analytics";
import { completeOnboardingFlow } from "$lib/analytics/onboardingFlow";
import { useAuthContext } from "$lib/components/authGuard/context";
import { useDiscordImportFlag } from "$lib/components/chatImport/useDiscordImportFlag.svelte";
import { useSlackImportFlag } from "$lib/components/chatImport/useSlackImportFlag.svelte";
import { HOME_LANDING_PATH } from "$lib/hooks";
import {
  CHAT_IMPORT_PROVIDERS,
  IMPORT_PICKER_PATH,
  importWizardAt,
  isImportPickerPath,
  nextStep,
  OWNER_STEPS,
  previousStep,
  resolveOnboardingFlow,
  stepAtPath,
  stepsForFlow,
} from "./steps";

export const ONBOARDING_FINISH_PATH_STORAGE_KEY = "reintersect::onboarding::finishPath";

const ONBOARDING_FLOW_CTX_KEY = "onboardingFlow";

const SETTINGS_WORKSPACE_PATH = "/settings/workspace";

const IMPORT_FLAG_WAIT = Duration.millis(1500);

interface ChatImportSync {
  readonly invitedCount: number;
}

const MEMBER_ROLES = [
  "owner",
  "admin",
  "member",
] as const satisfies readonly OnboardingMemberRole[];

const ROLE_FREE_STEPS = ["you", "workspace"] as const satisfies readonly OnboardingStepSlug[];

type OnboardingStepEventName =
  | "onboarding_back_clicked"
  | "onboarding_finish_later_clicked"
  | "onboarding_step_completed"
  | "onboarding_step_skipped"
  | "onboarding_step_viewed";

type OnboardingAdvanceEventName = "onboarding_step_completed" | "onboarding_step_skipped";

const memberRole = (role: string | undefined) =>
  Array.findFirst(MEMBER_ROLES, (known) => known === role).pipe(Option.getOrUndefined);

const ownerIndexOf = (slug: OnboardingStepSlug) =>
  Array.findFirst(OWNER_STEPS, (step) => step.slug === slug).pipe(
    Option.map((step) => step.index),
    Option.getOrElse(() => OWNER_STEPS.length),
  );

const storedFinishPath = () =>
  Option.fromNullable(sessionStorage.getItem(ONBOARDING_FINISH_PATH_STORAGE_KEY)).pipe(
    Option.filter((path) => path.startsWith("/") && !path.startsWith("//")),
  );

export class OnboardingFlowState {
  readonly #auth = useAuthContext();

  #viewedSlug = $state<OnboardingStepSlug | undefined>(undefined);
  #skipped = $state<readonly OnboardingStepSlug[]>([]);
  #role = $state<OnboardingMemberRole | undefined>(undefined);
  #roleResolved = $state(false);
  #landingPath = $state<string>(HOME_LANDING_PATH);
  #invitedCount = $state(0);

  readonly #slackFlag = useSlackImportFlag();
  readonly #discordFlag = useDiscordImportFlag();
  readonly #importWait = useTimeout(() => ({
    time: IMPORT_FLAG_WAIT,
    autoStart: true,
    execute: () => undefined,
  }));

  readonly #hasMember = $derived(this.#auth.memberId.length > 0);
  readonly #roleKnown = $derived(!this.#hasMember || this.#roleResolved);
  readonly #fromSettings = $derived(page.url.searchParams.get("from") === "settings");
  readonly #flow = $derived(
    this.#fromSettings || !this.#roleKnown ? "owner" : resolveOnboardingFlow(this.#role),
  );
  readonly #importSettled = $derived(
    (this.#slackFlag.flagResolved && this.#discordFlag.flagResolved) || !this.#importWait.isActive,
  );
  readonly #includeSlack = $derived(this.#slackFlag.flagValue === true);
  readonly #includeDiscord = $derived(this.#discordFlag.flagValue === true);
  readonly #importProviders = $derived(
    Array.filter(CHAT_IMPORT_PROVIDERS, (provider) =>
      Match.value(provider).pipe(
        Match.when("slack", () => this.#includeSlack),
        Match.when("discord", () => this.#includeDiscord),
        Match.exhaustive,
      ),
    ),
  );
  readonly #steps = $derived(
    stepsForFlow(this.#flow, {
      omitDomain: this.#auth.usesPublicEmailDomain,
      importProviders: this.#importProviders,
      omitTeam: this.#importProviders.length > 0 && this.#invitedCount > 0,
    }),
  );
  readonly #stepsWithImport = $derived(
    stepsForFlow(this.#flow, {
      omitDomain: this.#auth.usesPublicEmailDomain,
      importProviders: CHAT_IMPORT_PROVIDERS,
      omitTeam: false,
    }),
  );
  readonly #current = $derived(stepAtPath(this.#steps, page.url.pathname));
  readonly #importMayBeNext = $derived(
    this.#current.pipe(
      Option.flatMap((step) => nextStep(this.#stepsWithImport, step.slug)),
      Option.exists((step) => step.slug === "import"),
    ),
  );
  readonly #index = $derived(
    Option.match(this.#current, { onNone: () => 0, onSome: (step) => step.index }),
  );
  readonly #isFirst = $derived(this.#index === 0);
  readonly #isLast = $derived(this.#index === this.#steps.length - 1);
  readonly #roleFreeStep = $derived(
    Option.match(this.#current, {
      onNone: () => false,
      onSome: (step) => Array.some(ROLE_FREE_STEPS, (slug) => slug === step.slug),
    }),
  );
  readonly #awaitingRole = $derived(!(this.#roleKnown || this.#roleFreeStep));
  readonly #canAdvance = $derived(
    (this.#importSettled || !this.#importMayBeNext) &&
      !this.#awaitingRole &&
      Option.isSome(this.#current),
  );
  readonly #settingsSearch = $derived(this.#fromSettings ? "?from=settings" : "");
  readonly #backToPicker = $derived(
    this.#importProviders.length > 1 && Option.isSome(importWizardAt(page.url.pathname)),
  );
  readonly #backStep = $derived(
    this.#current.pipe(
      Option.filter(() => this.#roleKnown && !this.#fromSettings),
      Option.flatMap((step) => previousStep(this.#steps, step.slug)),
      Option.filter((step) => !step.required),
    ),
  );
  readonly #singleImportTarget = $derived(
    this.#current.pipe(
      Option.filter(
        (step) =>
          step.slug === "import" &&
          step.path !== IMPORT_PICKER_PATH &&
          isImportPickerPath(page.url.pathname),
      ),
      Option.map((step) => `${step.path}${page.url.search}`),
    ),
  );
  readonly #redirectTarget = $derived.by(() => {
    if (!(this.#roleKnown && this.#importSettled)) return Option.none<string>();

    return Option.orElse(this.#singleImportTarget, () =>
      stepAtPath(OWNER_STEPS, page.url.pathname).pipe(
        Option.filter(() => Option.isNone(this.#current)),
        Option.map((step) =>
          Array.findFirst(
            this.#steps,
            (available) => ownerIndexOf(available.slug) >= step.index,
          ).pipe(
            Option.match({
              onNone: () => this.finishPath,
              onSome: (available) => available.path,
            }),
          ),
        ),
      ),
    );
  });

  get hasMember() {
    return this.#hasMember;
  }

  get roleKnown() {
    return this.#roleKnown;
  }

  get flow() {
    return this.#flow;
  }

  get steps() {
    return this.#steps;
  }

  get current() {
    return this.#current;
  }

  get index() {
    return this.#index;
  }

  get isFirst() {
    return this.#isFirst;
  }

  get isLast() {
    return this.#isLast;
  }

  get awaitingRole() {
    return this.#awaitingRole;
  }

  get canAdvance() {
    return this.#canAdvance;
  }

  get canGoBack() {
    return this.#backToPicker || Option.isSome(this.#backStep);
  }

  get canFinishLater() {
    return this.#hasMember;
  }

  get includeSlack() {
    return this.#includeSlack;
  }

  get includeDiscord() {
    return this.#includeDiscord;
  }

  get importProviders() {
    return this.#importProviders;
  }

  get importSettled() {
    return this.#importSettled;
  }

  get fromSettings() {
    return this.#fromSettings;
  }

  get finishPath() {
    return Option.getOrElse(storedFinishPath(), () =>
      this.#fromSettings ? SETTINGS_WORKSPACE_PATH : this.#landingPath,
    );
  }

  get redirectTarget() {
    return this.#redirectTarget;
  }

  syncRole = (role: string | undefined, complete: boolean) => {
    this.#role = memberRole(role);
    this.#roleResolved = complete;
  };

  syncLandingPath = (path: string) => {
    this.#landingPath = path;
  };

  syncChatImport = ({ invitedCount }: ChatImportSync) => {
    this.#invitedCount = invitedCount;
  };

  viewed = () => {
    const step = Option.getOrUndefined(this.#current);
    if (!step || this.#fromSettings || this.#viewedSlug === step.slug) return;

    this.#viewedSlug = step.slug;
    this.#capture("onboarding_step_viewed", step.slug, step.index);
  };

  continue = () => this.#advance("onboarding_step_completed");

  skip = () => this.#advance("onboarding_step_skipped");

  back = () => {
    const step = Option.getOrUndefined(this.#current);
    if (!step) return;

    if (this.#backToPicker) {
      void goto(`${resolve(IMPORT_PICKER_PATH)}${this.#settingsSearch}`);
      return;
    }

    const previous = this.#backStep;
    if (Option.isNone(previous)) return;

    this.#capture("onboarding_back_clicked", step.slug, step.index);
    void goto(resolve(previous.value.path));
  };

  finishLater = () => {
    if (this.#awaitingRole) return;

    const step = Option.getOrUndefined(this.#current);
    const target = this.finishPath;

    if (step && !this.#fromSettings) {
      this.#capture("onboarding_finish_later_clicked", step.slug, step.index);
    }

    sessionStorage.removeItem(ONBOARDING_FINISH_PATH_STORAGE_KEY);
    void goto(target);
  };

  #leave() {
    const target = this.finishPath;

    sessionStorage.removeItem(ONBOARDING_FINISH_PATH_STORAGE_KEY);

    return goto(target);
  }

  #advance(event: OnboardingAdvanceEventName) {
    if (!this.#canAdvance) return Promise.resolve();

    const step = Option.getOrUndefined(this.#current);
    if (!step) return Promise.resolve();

    if (this.#fromSettings) return this.#leave();

    this.#capture(event, step.slug, step.index);

    if (event === "onboarding_step_skipped") {
      this.#skipped = Array.union(this.#skipped, [step.slug]);
    }

    const next = nextStep(this.#steps, step.slug);
    if (Option.isNone(next)) {
      analytics.capture("onboarding_completed", {
        flow: this.#flow,
        skipped_steps: this.#skipped.length,
        total_steps: this.#steps.length,
      });
      return goto(this.finishPath).then(() => completeOnboardingFlow());
    }

    return goto(resolve(next.value.path));
  }

  #capture(event: OnboardingStepEventName, step: OnboardingStepSlug, stepIndex: number) {
    analytics.capture(event, { step, flow: this.#flow, step_index: stepIndex });
  }
}

export const provideOnboardingFlow = () =>
  setContext(ONBOARDING_FLOW_CTX_KEY, new OnboardingFlowState());

export const useOnboardingFlow = () => {
  const flow = getContext<OnboardingFlowState | undefined>(ONBOARDING_FLOW_CTX_KEY);
  if (!flow) throw new Error("useOnboardingFlow was called outside provideOnboardingFlow");

  return flow;
};
