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
  import { Button, Input, Label, ResponsiveDialog, Stepper } from "@reintersect/ui";
  import { GranolaFolderList } from "$lib/components/ui/settings/parts/integrations";
  import GranolaIcon from "./GranolaIcon.svelte";

  const STEPS = [
    { step: 1, key: "key", title: "Key", icon: KeyRound },
    { step: 2, key: "folders", title: "Folders", icon: Folder },
    { step: 3, key: "sync", title: "Sync", icon: Zap },
  ] as const;

  const OUTCOME_LINES = {
    registered:
      "Instant sync is on. A meeting arrives the moment Granola finishes writing its notes.",
    plan: "This Granola plan has no webhooks, so Reintersect checks for new notes every 10 minutes.",
    scope:
      "The key's workspace scope is turned off, so Reintersect checks for new notes every 10 minutes.",
  } satisfies Record<GranolaSyncOutcome, string>;

  const HEADINGS = {
    key: {
      title: "Install Granola",
      description: "Meeting notes and transcripts become memory for the circles you choose.",
    },
    folders: {
      title: "Choose where notes land",
      description: "Send a folder to the whole workspace, to circles, or leave it out.",
    },
    sync: {
      title: "Turn on instant sync",
      description: "Granola can hand over a meeting the moment its notes are ready.",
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
    <Label for="{fieldId}-key" class="text-[13px]">Workspace API key</Label>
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
        Granola creates workspace keys under Settings. Reintersect keeps the key for this workspace
        and never shows it again.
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
        Turn this on and Granola pushes each meeting as soon as its notes are ready. Leave it off
        and Reintersect checks for new notes every 10 minutes.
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
        Checking
      {:else}
        Verify key
      {/if}
    </Button>
  {:else if step === "folders"}
    <Button class="bg-brand-600 text-white hover:bg-brand-700" onclick={onContinue}>
      Continue
    </Button>
  {:else if syncOutcome === null}
    <Button variant="ghost" class="text-muted-foreground" onclick={onDone}>Not now</Button>
    <Button
      class="bg-brand-600 text-white hover:bg-brand-700"
      disabled={registering}
      onclick={onRegister}
    >
      {#if registering}
        <LoaderCircle class="size-4 animate-spin" />
        Turning on
      {:else}
        Turn on instant sync
      {/if}
    </Button>
  {:else}
    <Button class="bg-brand-600 text-white hover:bg-brand-700" onclick={onDone}>Done</Button>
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
