<script lang="ts">
  import type {
    DiscordStepNavigation,
    DiscordWizardStep,
  } from "$lib/components/chatImport/discord/types";
  import type { ChatImportReviewLatch } from "$lib/components/chatImport/types";
  import { m } from "@reintersect/copy/messages";
  import { Option } from "effect";
  import { watch } from "runed";
  import { onMount, untrack } from "svelte";
  import { resolve } from "$app/paths";
  import { analytics } from "$lib/analytics";
  import { useChatImportActions } from "$lib/components/chatImport/chatImportActions.svelte";
  import CirclesPanel from "$lib/components/chatImport/circles/CirclesPanel.svelte";
  import {
    circlesStepView,
    showsWorkbench,
  } from "$lib/components/chatImport/circles/circlesStepView";
  import { LOAD_FAILED_LINE } from "$lib/components/chatImport/copy";
  import DiscordAnnouncePanel from "$lib/components/chatImport/discord/announce/DiscordAnnouncePanel.svelte";
  import DiscordConnectPanel from "$lib/components/chatImport/discord/connect/DiscordConnectPanel.svelte";
  import {
    discordConnectView,
    parseDiscordConnectFailure,
    takesOverWizard,
  } from "$lib/components/chatImport/discord/discordConnectView";
  import { discordRecoveryLabel } from "$lib/components/chatImport/discord/discordCopy";
  import {
    clampDiscordStep,
    discordResumeStep,
    discordRowOf,
    discordSteps,
    nextDiscordStep,
    parseDiscordStep,
    previousDiscordStep,
    slackImportInProgress,
  } from "$lib/components/chatImport/discord/discordWizardSteps";
  import DiscordPeoplePanel from "$lib/components/chatImport/discord/people/DiscordPeoplePanel.svelte";
  import ExtrasPanel from "$lib/components/chatImport/extras/ExtrasPanel.svelte";
  import {
    importFailureRecovery,
    UPLOAD_NEW_EXPORT_CTA,
  } from "$lib/components/chatImport/failureCopy";
  import HandoffPanel from "$lib/components/chatImport/handoff/HandoffPanel.svelte";
  import ExportDropZone from "$lib/components/chatImport/upload/ExportDropZone.svelte";
  import { useChatImport } from "$lib/components/chatImport/useChatImport.svelte";
  import OnboardingShell from "$lib/components/onboarding/OnboardingShell.svelte";
  import StepActions from "$lib/components/onboarding/StepActions.svelte";
  import { useOnboardingFlow } from "$lib/components/onboarding/useOnboardingFlow.svelte";
  import DiscordWizardProgress from "./DiscordWizardProgress.svelte";
  import { discordStepHeading } from "./discordStepHeading";

  interface Props {
    enabled: boolean;
    requested: string | null;
    failureParam: string | null;
    handoff: string | null;
    returnTo: string;
    onStep: (step: DiscordWizardStep, navigation: DiscordStepNavigation) => void;
    onClearParams: () => void;
  }

  const { enabled, requested, failureParam, handoff, returnTo, onStep, onClearParams }: Props =
    $props();

  const CHROME_WIDTH = "max-w-2xl";

  const flow = useOnboardingFlow();
  const importState = useChatImport(() => enabled);
  const actions = useChatImportActions();

  const row = $derived(discordRowOf(importState.current));
  const source = $derived(
    row?.source ?? (Option.isSome(actions.discordExportImportId) ? "export" : "oauth"),
  );
  const steps = $derived(discordSteps(source));
  const rowStep = $derived(discordResumeStep(row));
  const activeStep = $derived(
    clampDiscordStep({ steps, requested: parseDiscordStep(steps, requested), rowStep }),
  );
  const view = $derived(
    discordConnectView({
      row,
      failure: Option.orElse(actions.discordConnectFailure, () =>
        parseDiscordConnectFailure(failureParam),
      ),
      redirecting: actions.discordRedirecting,
      completing: actions.completingDiscordInstall,
      exportImportId: actions.discordExportImportId,
    }),
  );
  const screen = $derived(
    activeStep === "connect" || takesOverWizard(view) ? "connect" : activeStep,
  );

  let reviewLatch = $state<ChatImportReviewLatch>();

  const reviewing = $derived(reviewLatch?.screen === screen && reviewLatch.reviewing);
  const workbench = $derived(
    screen === "circles" &&
      showsWorkbench(circlesStepView({ row, reviewing, channels: importState.channels.length })),
  );
  const heading = $derived(
    discordStepHeading({ step: screen, row: row ?? null, source, reviewing }),
  );
  const canGoBack = $derived(Option.isSome(previousDiscordStep(steps, screen)) || flow.canGoBack);
  const ready = $derived(enabled && !importState.loading);
  const loadFailed = $derived(enabled && importState.error !== undefined);
  const blocked = $derived(slackImportInProgress(importState.current));
  const onCircles = $derived(ready && !loadFailed && !blocked && screen === "circles");
  const entry = $derived(flow.fromSettings ? "settings" : "onboarding");
  const slackImportPath = $derived(
    `${resolve("/onboarding/slack")}${flow.fromSettings ? "?from=settings" : ""}`,
  );
  const exportStalled = $derived(view.kind === "export" && view.failure !== null);
  const needsNewExport = $derived(
    exportStalled &&
      importFailureRecovery({ code: row?.failureCode ?? null, provider: "discord" }) ===
        "uploadExport",
  );
  const connectLabel = $derived.by(() => {
    if (view.kind === "connected") return m.common_actions_continue();
    if (view.kind === "failed") return discordRecoveryLabel(view);
    if (needsNewExport) return UPLOAD_NEW_EXPORT_CTA;
    if (exportStalled) return m.common_actions_try_again();

    return m.chat_import_discord_connect_cta();
  });
  const connectBusy = $derived(
    actions.isPending("beginDiscord") ||
      actions.isPending("reconnectDiscord") ||
      actions.isPending("retry") ||
      actions.completingDiscordInstall,
  );

  const onBack = () =>
    Option.match(previousDiscordStep(steps, screen), {
      onNone: () => flow.back(),
      onSome: (step) => onStep(step, "push"),
    });

  const onContinue = () =>
    onStep(clampDiscordStep({ steps, requested: nextDiscordStep(steps, screen), rowStep }), "push");

  const addBot = () => actions.beginDiscord("oauth", returnTo);

  const uploadInstead = () => {
    actions.beginDiscord("export");
    if (failureParam !== null) onClearParams();
  };

  const connectPrimary = () => {
    if (view.kind === "connected") return onStep(rowStep, "push");
    if (view.kind === "export") return actions.retry(view.importId);
    if (view.kind !== "failed" || view.recovery.kind === "begin") return addBot();
    if (view.recovery.kind === "reconnect") {
      return actions.reconnectDiscord(view.recovery.importId, returnTo);
    }

    return actions.retry(view.recovery.importId);
  };

  onMount(() => {
    if (handoff === null) return;

    actions.completeDiscordInstall(handoff);
    onClearParams();
  });

  $effect.pre(() => {
    const current = screen;
    const loaded = row;
    const order = steps;

    untrack(() => {
      if (!loaded || reviewLatch?.screen === current) return;

      reviewLatch = {
        screen: current,
        reviewing: order.indexOf(loaded.wizardStep) > order.indexOf(current),
      };
    });
  });

  watch(
    () => row?.wizardStep,
    (step, previous) => {
      if (!step) return;
      if (previous === "announce" && row?.announcedAt) return;
      if (previous && step !== previous) {
        onStep(step, "push");
        return;
      }
      if (!previous && step !== "connect" && requested === null) onStep(step, "replace");
    },
  );

  watch(
    () => (ready ? screen : undefined),
    (step) => {
      if (step) analytics.capture("import_step_viewed", { provider: "discord", step, entry });
    },
  );
</script>

{#snippet circlesCanvas()}
  <div class={["mx-auto w-full", CHROME_WIDTH, workbench && "lg:max-w-screen-xl"]}>
    <CirclesPanel {importState} {actions} {reviewing} {onBack} {onContinue} />
  </div>
{/snippet}

<OnboardingShell
  class={CHROME_WIDTH}
  showProgress={!flow.fromSettings}
  back={{ available: canGoBack, go: onBack }}
  title={ready ? heading.title : undefined}
  description={ready ? heading.description : undefined}
  canvas={onCircles ? circlesCanvas : undefined}
>
  {#if loadFailed}
    <p class="text-pretty text-[13px] text-muted-foreground" role="alert">{LOAD_FAILED_LINE}</p>

    <StepActions primaryLabel={m.common_actions_try_again()} onPrimary={importState.refetch} />
  {:else if ready && blocked}
    <div
      class="flex flex-col items-start gap-2 rounded-xl border border-border/70 px-4 py-3 sm:px-5"
      role="status"
    >
      <p class="text-pretty text-[13px] leading-5 text-muted-foreground">
        {m.chat_import_discord_connect_slack_in_progress()}
      </p>
      <a
        href={slackImportPath}
        class="rounded-sm text-[13px] font-medium underline decoration-muted-foreground/50 underline-offset-4 transition-colors hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {m.chat_import_discord_connect_slack_in_progress_link()}
      </a>
    </div>
  {:else if ready}
    <DiscordWizardProgress step={screen} {source} class="mb-6" />

    {#if screen === "connect"}
      <DiscordConnectPanel
        {view}
        busy={actions.isPending("beginDiscord")}
        onUploadInstead={uploadInstead}
        onConnectInstead={addBot}
      >
        {#snippet exportZone(importId)}
          <ExportDropZone {importId} provider="discord" />
        {/snippet}
      </DiscordConnectPanel>

      <StepActions
        showPrimary={view.kind !== "working" && (view.kind !== "export" || exportStalled)}
        primaryLabel={connectLabel}
        onPrimary={connectPrimary}
        primaryLoading={connectBusy}
        skippable={!flow.fromSettings}
        onSkip={() => void flow.skip()}
      />
    {:else if screen === "people" && row}
      <DiscordPeoplePanel {row} {actions} {reviewing} {onBack} {onContinue} />
    {:else if screen === "announce" && row}
      <DiscordAnnouncePanel {row} {actions} {reviewing} {onBack} {onContinue} />
    {:else if screen === "extras"}
      <ExtrasPanel {importState} {actions} {reviewing} {onBack} {onContinue} />
    {:else if screen !== "circles"}
      <HandoffPanel {importState} {actions} {onBack} />
    {/if}
  {/if}
</OnboardingShell>
