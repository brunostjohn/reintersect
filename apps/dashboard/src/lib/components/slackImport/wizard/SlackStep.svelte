<script lang="ts">
  import type { SlackReviewLatch, SlackWizardStep } from "$lib/components/slackImport/types";
  import { Array, Option } from "effect";
  import { watch } from "runed";
  import { onMount, untrack } from "svelte";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { analytics } from "$lib/analytics";
  import { useConnectFlag } from "$lib/components/connect/useConnectFlag.svelte";
  import OnboardingShell from "$lib/components/onboarding/OnboardingShell.svelte";
  import StepActions from "$lib/components/onboarding/StepActions.svelte";
  import { useOnboardingFlow } from "$lib/components/onboarding/useOnboardingFlow.svelte";
  import AnnouncePanel from "$lib/components/slackImport/announce/AnnouncePanel.svelte";
  import CirclesPanel from "$lib/components/slackImport/circles/CirclesPanel.svelte";
  import {
    circlesStepView,
    showsWorkbench,
  } from "$lib/components/slackImport/circles/circlesStepView";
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
  import PartnersPanel from "$lib/components/slackImport/partners/PartnersPanel.svelte";
  import { offersPartners } from "$lib/components/slackImport/partners/partnerChannels";
  import PeoplePanel from "$lib/components/slackImport/people/PeoplePanel.svelte";
  import { personStatus } from "$lib/components/slackImport/people/personStatus";
  import { useSlackImportActions } from "$lib/components/slackImport/slackImportActions.svelte";
  import ExportDropZone from "$lib/components/slackImport/upload/ExportDropZone.svelte";
  import { useSlackImport } from "$lib/components/slackImport/useSlackImport.svelte";
  import {
    clampStep,
    connectView,
    nextStep,
    parseConnectFailure,
    parseWizardStep,
    previousStep,
    resumeStep,
    stepIndex,
  } from "$lib/components/slackImport/wizardSteps";
  import SlackWizardProgress from "./SlackWizardProgress.svelte";

  const TRANSIENT_PARAMS = ["slackHandoff", "slackImport", "step"];

  const CHROME_WIDTH = "max-w-2xl";

  const flow = useOnboardingFlow();
  const importState = useSlackImport(() => flow.includeSlack);
  const actions = useSlackImportActions();
  const connectFlag = useConnectFlag();

  const row = $derived(importState.current);
  const rowStep = $derived(resumeStep(row));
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
  const connect = $derived(connectFlag.flagResolved ? connectFlag.flagValue === true : undefined);
  const partners = $derived(
    connect === true ? offersPartners(row) : row?.wizardStep === "partners",
  );
  const everyoneHere = $derived(
    importState.peopleLoaded &&
      Array.every(importState.people, (person) => personStatus(person) === "alreadyHere"),
  );

  let reviewLatch = $state<SlackReviewLatch>();

  const reviewing = $derived(reviewLatch?.screen === screen && reviewLatch.reviewing);
  const workbench = $derived(
    screen === "circles" &&
      showsWorkbench(circlesStepView({ row, reviewing, channels: importState.channels.length })),
  );
  const heading = $derived(
    stepHeading({ step: screen, row: row ?? null, everyoneHere, reviewing }),
  );
  const canGoBack = $derived(Option.isSome(previousStep(screen, partners)) || flow.canGoBack);
  const ready = $derived(flow.includeSlack && !importState.loading);
  const passingThrough = $derived(screen === "partners" && connect !== true && !reviewing);
  const headed = $derived(ready && !passingThrough);
  const loadFailed = $derived(flow.includeSlack && importState.error !== undefined);
  const onCircles = $derived(ready && !loadFailed && screen === "circles");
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
    Option.match(previousStep(screen, partners), {
      onNone: () => flow.back(),
      onSome: (step) => void goToStep(step),
    });

  const onContinue = () => void goToStep(clampStep(nextStep(screen, partners), rowStep));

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
      if (!step) return;
      if (previous && step !== previous) {
        void goToStep(step);
        return;
      }
      if (!previous && step !== "connect" && !page.url.searchParams.has("step")) {
        void goto(searchWith(Option.some(step)), {
          replaceState: true,
          keepFocus: true,
          noScroll: true,
        });
      }
    },
  );

  watch(
    () => (ready ? screen : undefined),
    (step) => {
      if (step) analytics.capture("slack_import_step_viewed", { step, entry });
    },
  );
</script>

{#snippet circlesCanvas()}
  <div class={["mx-auto w-full", CHROME_WIDTH, workbench && "lg:max-w-screen-xl"]}>
    <CirclesPanel
      {importState}
      {actions}
      {reviewing}
      {onBack}
      {onContinue}
      connectNotes={connect === true}
    />
  </div>
{/snippet}

<OnboardingShell
  class={CHROME_WIDTH}
  showProgress={!flow.fromSettings}
  back={{ available: canGoBack, go: onBack }}
  title={headed ? heading.title : undefined}
  description={headed ? heading.description : undefined}
  canvas={onCircles ? circlesCanvas : undefined}
>
  {#if loadFailed}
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
    {:else if screen === "partners"}
      <PartnersPanel {importState} {actions} {reviewing} {onBack} {onContinue} {connect} />
    {:else if screen === "people"}
      <PeoplePanel {importState} {actions} {reviewing} {onBack} {onContinue} />
    {:else if screen === "announce"}
      <AnnouncePanel {importState} {actions} {reviewing} {onBack} {onContinue} />
    {:else if screen === "extras"}
      <ExtrasPanel {importState} {actions} {reviewing} {onBack} {onContinue} />
    {:else if screen !== "circles"}
      <HandoffPanel {importState} {actions} {onBack} />
    {/if}
  {/if}
</OnboardingShell>
