<script lang="ts">
  import type {
    SlackConnectFailure,
    SlackReviewLatch,
    SlackWizardStep,
  } from "$lib/components/slackImport/types";
  import { Array, Option } from "effect";
  import { watch } from "runed";
  import { onMount, untrack } from "svelte";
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
  import SlackWizardProgress from "$lib/components/slackImport/wizard/SlackWizardProgress.svelte";
  import {
    clampStep,
    connectView,
    nextStep,
    previousStep,
    resumeStep,
    stepIndex,
  } from "$lib/components/slackImport/wizardSteps";

  interface Props {
    requested: SlackWizardStep | undefined;
    handoff: string | undefined;
    failure: SlackConnectFailure | undefined;
    onClearFailure: () => void;
  }

  let { requested = $bindable(), handoff, failure, onClearFailure }: Props = $props();

  const CHROME_WIDTH = "max-w-2xl";

  const flow = useOnboardingFlow();
  const importState = useSlackImport(() => flow.includeSlack);
  const actions = useSlackImportActions();
  const connectFlag = useConnectFlag();

  const row = $derived(importState.current);
  const rowStep = $derived(resumeStep(row));
  const activeStep = $derived(clampStep(Option.fromNullable(requested), rowStep));
  const view = $derived(
    connectView({
      row,
      failure: Option.orElse(actions.connectFailure, () => Option.fromNullable(failure)),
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
  const connectLabel = $derived.by(() => {
    if (view.kind === "failed") return CONNECT_RETRY_CTA;
    if (view.kind === "connected") return CONNECT_CONTINUE_CTA;

    return CONNECT_CTA;
  });

  const goToStep = (step: SlackWizardStep) => {
    requested = step;
  };

  const onBack = () =>
    Option.match(previousStep(screen, partners), {
      onNone: () => flow.back(),
      onSome: goToStep,
    });

  const onContinue = () => goToStep(clampStep(nextStep(screen, partners), rowStep));

  const startOAuth = () => actions.begin({ method: "oauth", returnTo: "/onboarding/slack" });

  const uploadInstead = () => {
    actions.begin({ method: "export" });
    onClearFailure();
  };

  const connectPrimary = () => {
    if (view.kind === "connected") {
      goToStep(rowStep);
      return;
    }

    startOAuth();
  };

  onMount(() => {
    if (handoff) actions.completeOAuth(handoff);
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
      if (step && previous && step !== previous) goToStep(step);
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
    <p class="text-[13px] text-muted-foreground" role="alert">{LOAD_FAILED_LINE}</p>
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
