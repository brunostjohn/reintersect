<!-- biome-ignore-all lint/a11y/noHeaderScope: scope is a GranolaFolderList prop, not a table cell attribute -->
<script lang="ts">
  import type { ConnectorHistoryDays, WorkspaceGranolaFolder } from "@reintersect/effect/schema";
  import type { ConnectorImportRow } from "$lib/components/ui/settings/parts/circle/connectorRows";
  import type {
    GranolaCircleOption,
    GranolaConnectStep,
    GranolaFolderChoice,
    GranolaFoldersStatus,
    GranolaFolderTarget,
    GranolaSyncOutcome,
  } from "./useGranolaConnect.svelte";
  import Check from "@lucide/svelte/icons/check";
  import Folder from "@lucide/svelte/icons/folder";
  import KeyRound from "@lucide/svelte/icons/key-round";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Timer from "@lucide/svelte/icons/timer";
  import Zap from "@lucide/svelte/icons/zap";
  import { m } from "@reintersect/copy/messages";
  import { Button, Input, Label, ResponsiveDialog, Stepper } from "@reintersect/ui";
  import { GranolaFolderList } from "$lib/components/ui/settings/parts/integrations";
  import GranolaIcon from "./GranolaIcon.svelte";

  const STEPS = [
    { step: 1, key: "key", title: m.settings_workspace_granola_step_key(), icon: KeyRound },
    { step: 2, key: "folders", title: m.settings_workspace_granola_step_folders(), icon: Folder },
    { step: 3, key: "sync", title: m.settings_workspace_granola_step_sync(), icon: Zap },
  ] as const;

  const OUTCOME_LINES = {
    registered: m.settings_workspace_granola_outcome_registered(),
    plan: m.settings_workspace_granola_outcome_plan(),
    scope: m.settings_workspace_granola_outcome_scope(),
  } satisfies Record<GranolaSyncOutcome, string>;

  const HEADINGS = {
    key: {
      title: m.settings_workspace_granola_key_title(),
      description: m.settings_workspace_integrations_granola_description(),
    },
    folders: {
      title: m.settings_workspace_granola_folders_title(),
      description: m.settings_workspace_granola_folders_description(),
    },
    sync: {
      title: m.settings_workspace_granola_sync_title(),
      description: m.settings_workspace_granola_sync_description(),
    },
  };

  interface Props {
    open: boolean;
    step: GranolaConnectStep;
    verifying: boolean;
    keyError: string | null;
    folders: readonly WorkspaceGranolaFolder[];
    foldersStatus: GranolaFoldersStatus;
    everything: boolean;
    circles: readonly GranolaCircleOption[];
    choiceFor: (folderId: string) => GranolaFolderChoice;
    isSaving: (folderId: string) => boolean;
    importFor: (folderId: string) => ConnectorImportRow | undefined;
    historyDays: ConnectorHistoryDays;
    paid: boolean;
    onhistorydays: (days: ConnectorHistoryDays) => void;
    registering: boolean;
    syncOutcome: GranolaSyncOutcome | null;
    syncError: string | null;
    onOpenChange: (open: boolean) => void;
    onVerify: (apiKey: string) => void;
    onRetryFolders: () => void;
    onChoose: (target: GranolaFolderTarget) => void;
    onContinue: () => void;
    onRegister: () => void;
    onDone: () => void;
  }

  const {
    open,
    step,
    verifying,
    keyError,
    folders,
    foldersStatus,
    everything,
    circles,
    choiceFor,
    isSaving,
    importFor,
    historyDays,
    paid,
    onhistorydays,
    registering,
    syncOutcome,
    syncError,
    onOpenChange,
    onVerify,
    onRetryFolders,
    onChoose,
    onContinue,
    onRegister,
    onDone,
  }: Props = $props();

  const fieldId = $props.id();

  let apiKey = $state("");

  const trimmedKey = $derived(apiKey.trim());
  const heading = $derived(HEADINGS[step]);

  const submitKey = () => {
    if (trimmedKey.length === 0 || verifying) return;

    onVerify(trimmedKey);
  };

  const submitKeyOnEnter = (event: KeyboardEvent) => {
    if (event.key !== "Enter") return;

    event.preventDefault();
    submitKey();
  };
</script>

{#snippet keyStep()}
  <div class="space-y-2">
    <Label for="{fieldId}-key" class="text-[13px]">
      {m.settings_workspace_granola_key_label()}
    </Label>
    <!-- i18n-ignore: Granola key prefix -->
    <Input
      id="{fieldId}-key"
      type="password"
      bind:value={apiKey}
      onkeydown={submitKeyOnEnter}
      disabled={verifying}
      spellcheck={false}
      autocomplete="new-password"
      autocapitalize="off"
      autocorrect="off"
      placeholder="grn_"
      class="text-sm"
      aria-invalid={keyError ? "true" : undefined}
      aria-describedby="{fieldId}-key-note"
    />
    {#if keyError}
      <p id="{fieldId}-key-note" role="alert" class="text-[13px] leading-snug text-destructive">
        {keyError}
      </p>
    {:else}
      <p id="{fieldId}-key-note" class="text-[13px] leading-snug text-muted-foreground">
        {m.settings_workspace_granola_key_hint()}
      </p>
    {/if}
  </div>
{/snippet}

{#snippet foldersStep()}
  <GranolaFolderList
    {folders}
    status={foldersStatus}
    scope="workspace"
    {everything}
    {circles}
    {choiceFor}
    {isSaving}
    {importFor}
    {historyDays}
    {paid}
    {onhistorydays}
    {onChoose}
    onretry={onRetryFolders}
  />
{/snippet}

{#snippet syncStep()}
  {#if syncOutcome === null}
    <div class="rounded-xl border border-border/70 bg-muted/40 px-4 py-3.5">
      <p class="text-[13px] leading-relaxed text-muted-foreground">
        {m.settings_workspace_granola_sync_explainer()}
      </p>
    </div>
    {#if syncError}
      <p role="alert" class="mt-2 text-[13px] text-destructive">{syncError}</p>
    {/if}
  {:else}
    <div class="flex items-start gap-3 rounded-xl border border-border/70 bg-muted/40 px-4 py-3.5">
      <span
        class="mt-px flex size-6 shrink-0 items-center justify-center rounded-full bg-background text-muted-foreground"
        aria-hidden="true"
      >
        {#if syncOutcome === "registered"}
          <Check class="size-3.5 text-brand-600 dark:text-brand-300" />
        {:else}
          <Timer class="size-3.5" />
        {/if}
      </span>
      <p class="text-[13px] leading-relaxed text-muted-foreground" role="status">
        {OUTCOME_LINES[syncOutcome]}
      </p>
    </div>
  {/if}
{/snippet}

{#snippet footerActions()}
  {#if step === "key"}
    <Button
      class="bg-brand-600 text-white hover:bg-brand-700"
      disabled={trimmedKey.length === 0 || verifying}
      onclick={submitKey}
    >
      {#if verifying}
        <LoaderCircle class="size-4 animate-spin" />
        {m.settings_workspace_granola_checking()}
      {:else}
        {m.settings_workspace_granola_verify_key()}
      {/if}
    </Button>
  {:else if step === "folders"}
    <Button class="bg-brand-600 text-white hover:bg-brand-700" onclick={onContinue}>
      {m.common_actions_continue()}
    </Button>
  {:else if syncOutcome === null}
    <Button variant="ghost" class="text-muted-foreground" onclick={onDone}>
      {m.common_actions_not_now()}
    </Button>
    <Button
      class="bg-brand-600 text-white hover:bg-brand-700"
      disabled={registering}
      onclick={onRegister}
    >
      {#if registering}
        <LoaderCircle class="size-4 animate-spin" />
        {m.settings_workspace_granola_turning_on()}
      {:else}
        {m.settings_workspace_granola_sync_title()}
      {/if}
    </Button>
  {:else}
    <Button class="bg-brand-600 text-white hover:bg-brand-700" onclick={onDone}>
      {m.common_actions_done()}
    </Button>
  {/if}
{/snippet}

<ResponsiveDialog.Root {open} {onOpenChange} drawerRepositionInputs={false}>
  <ResponsiveDialog.Content class="sm:max-w-lg" drawerClass="max-h-[92dvh] overflow-y-auto">
    <ResponsiveDialog.Header>
      <div class="flex items-center gap-3">
        <div
          class="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-muted/40"
          aria-hidden="true"
        >
          <GranolaIcon class="size-4" />
        </div>
        <div class="min-w-0 space-y-0.5 text-left">
          <ResponsiveDialog.Title class="text-base">{heading.title}</ResponsiveDialog.Title>
          <ResponsiveDialog.Description class="text-[13px]">
            {heading.description}
          </ResponsiveDialog.Description>
        </div>
      </div>
    </ResponsiveDialog.Header>

    <div class="max-md:px-4">
      <Stepper.Root step={STEPS.findIndex((item) => item.key === step) + 1}>
        <Stepper.Nav orientation="horizontal" class="w-full px-1">
          {#each STEPS as item (item.step)}
            <Stepper.Item>
              <Stepper.Trigger class="flex flex-col items-center gap-1.5" disabled>
                <Stepper.Indicator class="z-10 size-7"><item.icon /></Stepper.Indicator>
                <Stepper.Title class="text-[11px] font-medium leading-none">
                  {item.title}
                </Stepper.Title>
              </Stepper.Trigger>
              <Stepper.Separator />
            </Stepper.Item>
          {/each}
        </Stepper.Nav>
      </Stepper.Root>

      {#key step}
        <div class="mt-6 animate-message-reveal motion-reduce:animate-none">
          {#if step === "key"}
            {@render keyStep()}
          {:else if step === "folders"}
            {@render foldersStep()}
          {:else}
            {@render syncStep()}
          {/if}
        </div>
      {/key}
    </div>

    <ResponsiveDialog.Footer class="max-md:pb-[calc(env(safe-area-inset-bottom)+1rem)]">
      {@render footerActions()}
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
