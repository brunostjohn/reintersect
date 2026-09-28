<script lang="ts">
  import type { SlackReviewLatch, SlackWizardStep } from "$lib/components/slackImport/types";
  import { Array, Option } from "effect";
  import { watch } from "runed";
  import { onMount, untrack } from "svelte";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { analytics } from "$lib/analytics";
  import OnboardingShell from "$lib/components/onboarding/OnboardingShell.svelte";
  import StepActions from "$lib/components/onboarding/StepActions.svelte";
  import { useOnboardingFlow } from "$lib/components/onboarding/useOnboardingFlow.svelte";
  import AnnouncePanel from "$lib/components/slackImport/announce/AnnouncePanel.svelte";
  import CirclesPanel from "$lib/components/slackImport/circles/CirclesPanel.svelte";
  import ConnectPanel from "$lib/components/slackImport/connect/ConnectPanel.svelte";
  import {
    CONNECT_CONTINUE_CTA,
    CONNECT_CTA,
    CONNECT_RETRY_CTA,
    LOAD_FAILED_LINE,
    stepHeading,
  } from "$lib/components/slackImport/copy";
  import ExtrasPanel from "$lib/components/slackImport/extras/ExtrasPanel.svelte";
  import HandoffPanel from "$lib/components/slackImport/handoff/HandoffPanel.svelte";
  import PeoplePanel from "$lib/components/slackImport/people/PeoplePanel.svelte";
  import { personStatus } from "$lib/components/slackImport/people/personStatus";
  import { useSlackImportActions } from "$lib/components/slackImport/slackImportActions.svelte";
  import ExportDropZone from "$lib/components/slackImport/upload/ExportDropZone.svelte";
  import { useSlackImport } from "$lib/components/slackImport/useSlackImport.svelte";
  import {
    clampStep,
    connectView,
    parseConnectFailure,
    parseWizardStep,
    previousStep,
    SLACK_WIZARD_STEPS,
    stepIndex,
  } from "$lib/components/slackImport/wizardSteps";
  import SlackWizardProgress from "./SlackWizardProgress.svelte";

  const TRANSIENT_PARAMS = ["slackHandoff", "slackImport", "step"];

  const flow = useOnboardingFlow();
  const importState = useSlackImport(() => flow.includeSlack);
  const actions = useSlackImportActions();

  const row = $derived(importState.current);
  const rowStep = $derived(row?.wizardStep ?? "connect");
  const activeStep = $derived(
    clampStep(parseWizardStep(page.url.searchParams.get("step")), rowStep),
  );
  const view = $derived(
    connectView({
      row,
      failure: Option.orElse(actions.connectFailure, () =>
        parseConnectFailure(page.url.searchParams.get("slackImport")),
      ),
      redirecting: actions.redirecting,
      completing: actions.completingOAuth,
      exportImportId: actions.exportImportId,
    }),
  );
  const onConnect = $derived(
    activeStep === "connect" || view.kind === "working" || view.kind === "failed",
  );
  const screen = $derived(onConnect ? "connect" : activeStep);
  const everyoneHere = $derived(
    importState.peopleLoaded &&
      Array.every(importState.people, (person) => personStatus(person) === "alreadyHere"),
  );

  let reviewLatch = $state<SlackReviewLatch>();

  const reviewing = $derived(reviewLatch?.screen === screen && reviewLatch.reviewing);
  const heading = $derived(
    stepHeading({ step: screen, row: row ?? null, everyoneHere, reviewing }),
  );
  const canGoBack = $derived(Option.isSome(previousStep(screen)) || flow.canGoBack);
  const ready = $derived(flow.includeSlack && !importState.loading);
  const entry = $derived(flow.fromSettings ? "settings" : "onboarding");
  const connectLabel = $derived.by(() => {
    if (view.kind === "failed") return CONNECT_RETRY_CTA;
    if (view.kind === "connected") return CONNECT_CONTINUE_CTA;

    return CONNECT_CTA;
  });

  const searchWith = (step: Option.Option<SlackWizardStep>) => {
    const kept = Array.filter(
      [...page.url.searchParams],
      ([name]) => !Array.contains(TRANSIENT_PARAMS, name),
    );
    const search = new URLSearchParams(
      Option.match(step, {
        onNone: () => kept,
        onSome: (value) => Array.append(kept, ["step", value]),
      }),
    ).toString();

    return search.length > 0 ? `${page.url.pathname}?${search}` : page.url.pathname;
  };

  const goToStep = (step: SlackWizardStep) =>
    goto(searchWith(Option.some(step)), { keepFocus: true, noScroll: true });

  const onBack = () =>
    Option.match(previousStep(screen), {
      onNone: () => flow.back(),
      onSome: (step) => void goToStep(step),
    });

  const onContinue = () =>
    void goToStep(clampStep(Array.get(SLACK_WIZARD_STEPS, stepIndex(screen) + 1), rowStep));

  const startOAuth = () => actions.begin({ method: "oauth", returnTo: searchWith(Option.none()) });

  const uploadInstead = () => {
    actions.begin({ method: "export" });
    if (!page.url.searchParams.has("slackImport")) return;

    void goto(searchWith(parseWizardStep(page.url.searchParams.get("step"))), {
      replaceState: true,
      keepFocus: true,
      noScroll: true,
    });
  };

  const connectPrimary = () => {
    if (view.kind === "connected") {
      void goToStep(rowStep);
      return;
    }

    startOAuth();
  };

  onMount(() => {
    const handoff = page.url.searchParams.get("slackHandoff");
    if (!handoff) return;

    actions.completeOAuth(handoff);
    void goto(searchWith(parseWizardStep(page.url.searchParams.get("step"))), {
      replaceState: true,
      keepFocus: true,
      noScroll: true,
    });
  });

  $effect.pre(() => {
    const current = screen;
    const loaded = row;

    untrack(() => {
      if (!loaded || reviewLatch?.screen === current) return;

      reviewLatch = {
        screen: current,
        reviewing: stepIndex(loaded.wizardStep) > stepIndex(current),
      };
    });
  });

  watch(
    () => row?.wizardStep,
    (step, previous) => {
      if (step && previous && step !== previous) void goToStep(step);
    },
  );

  watch(
    () => (ready ? screen : undefined),
    (step) => {
      if (step) analytics.capture("slack_import_step_viewed", { step, entry });
    },
  );
</script>

<OnboardingShell
  class="max-w-2xl"
  showProgress={!flow.fromSettings}
  back={{ available: canGoBack, go: onBack }}
  title={ready ? heading.title : undefined}
  description={ready ? heading.description : undefined}
>
  {#if flow.includeSlack && importState.error}
    <p class="text-[13px] text-muted-foreground" role="alert">
      {LOAD_FAILED_LINE}
    </p>
  {:else if ready}
    <SlackWizardProgress step={screen} class="mb-6" />

    {#if screen === "connect"}
      <ConnectPanel
        {view}
        busy={actions.isPending("begin")}
        onUploadInstead={uploadInstead}
        onConnectInstead={startOAuth}
      >
        {#snippet exportZone(importId)}
          <ExportDropZone {importId} />
        {/snippet}
      </ConnectPanel>

      <StepActions
        showPrimary={view.kind !== "working" && view.kind !== "export"}
        primaryLabel={connectLabel}
        onPrimary={connectPrimary}
        primaryLoading={actions.isPending("begin") || actions.completingOAuth}
        skippable
        onSkip={() => void flow.skip()}
      />
    {:else if screen === "circles"}
      <CirclesPanel {importState} {actions} {reviewing} {onBack} {onContinue} />
    {:else if screen === "people"}
      <PeoplePanel {importState} {actions} {reviewing} {onBack} {onContinue} />
    {:else if screen === "announce"}
      <AnnouncePanel {importState} {actions} {reviewing} {onBack} {onContinue} />
    {:else if screen === "extras"}
      <ExtrasPanel {importState} {actions} {reviewing} {onBack} {onContinue} />
    {:else}
      <HandoffPanel {importState} {actions} {onBack} />
    {/if}
  {/if}
</OnboardingShell>
