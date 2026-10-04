<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Array, Option } from "effect";

  type WindowDays = 30 | 90;

  interface SwitchRowOptions {
    readonly id: string;
    readonly label: string;
    readonly detail: string;
    readonly checked: boolean;
    readonly onChange: (value: boolean) => void;
  }

  const windowLabel = (days: WindowDays) => m.chat_import_extras_window_last_days({ days });

  const WINDOW_OPTIONS: ReadonlyArray<{ readonly days: WindowDays; readonly label: string }> = [
    { days: 90, label: windowLabel(90) },
    { days: 30, label: windowLabel(30) },
  ];

  const BILLING_HREF = "/settings/workspace/billing";

  const parseWindow = (value: string) =>
    Array.findFirst(WINDOW_OPTIONS, (option) => String(option.days) === value);
</script>

<script lang="ts">
  import type { ChatImportReviewableStepPanelProps } from "$lib/components/chatImport/types";
  import { Label, Select, Switch } from "@reintersect/ui";
  import StepActions from "$lib/components/onboarding/StepActions.svelte";
  import { useWorkspacePlan } from "$lib/hooks";
  import CantBringList from "./CantBringList.svelte";
  import DetectedIntegrations from "./DetectedIntegrations.svelte";
  import { detectedIntegrations } from "./detectedIntegrations";
  import { customEmojiDetail, FINISH_SETUP_CTA, WINDOW_DETAILS } from "./extrasCopy";

  interface Props extends ChatImportReviewableStepPanelProps {}

  const { importState, actions, reviewing, onBack, onContinue }: Props = $props();

  const plan = useWorkspacePlan();

  const row = $derived(importState.current);
  const connected = $derived(Boolean(row?.connectedAt));
  const slack = $derived(row?.provider === "slack");
  const circleCount = $derived(Array.filter(importState.groups, (group) => group.confirmed).length);
  const pending = $derived(actions.isPending("confirmOptions"));
  const locked = $derived(reviewing || pending);

  let bookmarksChoice = $state<boolean>();
  let emojiChoice = $state<boolean>();
  let memoryChoice = $state<boolean>();
  let pinsChoice = $state<boolean>();
  let windowChoice = $state<WindowDays>();

  const includeBookmarks = $derived(bookmarksChoice ?? row?.includeBookmarks ?? true);
  const includeEmoji = $derived(emojiChoice ?? row?.includeEmoji ?? true);
  const includePins = $derived(pinsChoice ?? row?.includePins ?? true);
  const includeMemory = $derived(memoryChoice ?? row?.includeMemory ?? true);
  const savedWindow = $derived<WindowDays>(row?.windowDays === 30 ? 30 : 90);
  const unpaid = $derived(plan.resolved && !plan.paid);
  const allowedWindow = $derived<WindowDays>(unpaid ? 30 : (windowChoice ?? savedWindow));
  const windowDays = $derived<WindowDays>(reviewing ? savedWindow : allowedWindow);

  const selectWindow = (value: string) =>
    Option.match(parseWindow(value), {
      onNone: () => undefined,
      onSome: (option) => {
        windowChoice = option.days;
      },
    });

  const finish = () => {
    if (!row) return;

    actions.confirmOptions(row.id, {
      windowDays,
      includeBookmarks: slack && connected && includeBookmarks,
      includePins: slack && includePins,
      includeEmoji: connected && includeEmoji,
      includeMemory,
    });
  };
</script>

{#snippet switchRow({ id, label, detail, checked, onChange }: SwitchRowOptions)}
  <div class="flex items-center justify-between gap-4 px-4 py-3 sm:px-5">
    <div class="flex min-w-0 flex-col gap-0.5">
      <Label for={id} class="text-[13px] font-medium">{label}</Label>
      <p class="text-pretty text-xs text-muted-foreground">{detail}</p>
    </div>
    <Switch {id} {checked} onCheckedChange={onChange} disabled={locked} />
  </div>
{/snippet}

{#if row}
  <div class="flex flex-col gap-6">
    <div class="divide-y divide-border/70 rounded-xl border border-border/70">
      {#if slack && connected}
        {@render switchRow({
          id: "slack-extras-bookmarks",
          label: m.chat_import_extras_bookmarks_label(),
          detail: m.chat_import_extras_bookmarks_detail({ count: circleCount }),
          checked: includeBookmarks,
          onChange: (value) => (bookmarksChoice = value),
        })}
      {/if}

      {#if slack}
        {@render switchRow({
          id: "slack-extras-pins",
          label: m.chat_import_extras_pins_label(),
          detail: m.chat_import_extras_pins_detail(),
          checked: includePins,
          onChange: (value) => (pinsChoice = value),
        })}
      {/if}

      {#if connected}
        {@render switchRow({
          id: "slack-extras-emoji",
          label: m.chat_import_custom_emoji_label(),
          detail: customEmojiDetail(row.customEmojiCount),
          checked: includeEmoji,
          onChange: (value) => (emojiChoice = value),
        })}
      {/if}

      {@render switchRow({
        id: "slack-extras-memory",
        label: m.chat_import_extras_memory_label(),
        detail: m.chat_import_extras_memory_detail(),
        checked: includeMemory,
        onChange: (value) => (memoryChoice = value),
      })}

      <div
        class="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5"
      >
        <div class="flex min-w-0 flex-col gap-0.5">
          <span id="slack-extras-window" class="text-[13px] font-medium"
            >{m.chat_import_extras_window_label()}</span
          >
          <p class="text-pretty text-xs text-muted-foreground">
            {WINDOW_DETAILS[row.provider]}
          </p>
          {#if unpaid && !reviewing}
            <p class="text-pretty text-xs text-muted-foreground">
              {m.chat_import_extras_window_paid_line()}
              <a
                href={BILLING_HREF}
                class="underline underline-offset-2 transition-colors hover:text-foreground"
                >{m.chat_import_extras_window_see_plans()}</a
              >
            </p>
          {/if}
        </div>
        <Select.Root
          type="single"
          value={String(windowDays)}
          onValueChange={selectWindow}
          disabled={locked}
        >
          <Select.Trigger
            aria-labelledby="slack-extras-window"
            class="h-8 w-auto max-w-none shrink-0 gap-2 border-0 bg-secondary px-2.5 py-0 text-[13px] font-medium text-secondary-foreground shadow-none transition-colors hover:bg-secondary/80 focus:ring-2 focus:ring-ring focus:ring-offset-0"
          >
            <span>{windowLabel(windowDays)}</span>
          </Select.Trigger>
          <Select.Content class="min-w-40">
            {#each WINDOW_OPTIONS as option (option.days)}
              <Select.Item
                value={String(option.days)}
                label={option.label}
                disabled={unpaid && option.days !== 30}
              />
            {/each}
          </Select.Content>
        </Select.Root>
      </div>
    </div>

    <DetectedIntegrations
      provider={row.provider}
      integrations={detectedIntegrations(row.detectedIntegrations)}
    />

    <CantBringList
      provider={row.provider}
      huddleTranscriptCount={row.huddleTranscriptCount}
      groupDmCount={row.groupDmCount}
    />
  </div>

  {#if reviewing}
    <StepActions
      primaryLabel={m.common_actions_continue()}
      onPrimary={onContinue}
      skippable
      skipLabel={m.common_actions_back()}
      onSkip={onBack}
    />
  {:else}
    <StepActions primaryLabel={FINISH_SETUP_CTA} onPrimary={finish} primaryLoading={pending} />
  {/if}
{/if}
