<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Command } from "@reintersect/ui";
  import { Array } from "effect";
  import AppGithubTrustDialogCombobox, {
    COMBOBOX_ITEM_CLASS,
    COMBOBOX_STATUS_CLASS,
  } from "./AppGithubTrustDialogCombobox.svelte";

  interface Props {
    id: string;
    labelId: string;
    selected: string | null;
    options: ReadonlyArray<string>;
    defaultOption?: string | null;
    anyLabel: string;
    searchPlaceholder: string;
    useLabel: (value: string) => string;
    loadingLabel: string;
    loading?: boolean;
    note?: string | null;
    disabled?: boolean;
    onChange: (value: string | null) => void;
  }

  const {
    id,
    labelId,
    selected,
    options,
    defaultOption = null,
    anyLabel,
    searchPlaceholder,
    useLabel,
    loadingLabel,
    loading = false,
    note = null,
    disabled = false,
    onChange,
  }: Props = $props();

  let open = $state(false);
  let query = $state("");

  const typed = $derived(query.trim());
  const matches = $derived(
    Array.filter(options, (option) => option.toLowerCase().includes(typed.toLowerCase())),
  );
  const custom = $derived(typed === "" || Array.contains(options, typed) ? null : typed);

  const choose = (value: string | null) => {
    onChange(value);
    open = false;
  };
</script>

<AppGithubTrustDialogCombobox
  {id}
  {labelId}
  {searchPlaceholder}
  {disabled}
  busy={loading}
  bind:open
  bind:query
>
  {#snippet value()}
    {#if selected === null}
      <span class="truncate text-muted-foreground">{anyLabel}</span>
    {:else}
      <span class="truncate">{selected}</span>
      {#if selected === defaultOption}
        <span class="shrink-0 text-xs text-muted-foreground">{m.apps_github_branch_default()}</span>
      {/if}
    {/if}
  {/snippet}

  {#if typed === ""}
    <Command.Item value="any" class={COMBOBOX_ITEM_CLASS} onSelect={() => choose(null)}>
      <span class="min-w-0 flex-1 truncate">{anyLabel}</span>
      {#if selected === null}
        <Check class="size-3.5 shrink-0" aria-hidden="true" />
      {/if}
    </Command.Item>
  {/if}
  {#each matches as option (option)}
    <Command.Item
      value={`option:${option}`}
      class={COMBOBOX_ITEM_CLASS}
      onSelect={() => choose(option)}
    >
      <span class="min-w-0 flex-1 truncate">{option}</span>
      {#if option === defaultOption}
        <span class="shrink-0 text-xs text-muted-foreground">{m.apps_github_branch_default()}</span>
      {/if}
      {#if option === selected}
        <Check class="size-3.5 shrink-0" aria-hidden="true" />
      {/if}
    </Command.Item>
  {/each}
  {#if custom !== null}
    <Command.Item
      value={`use:${custom}`}
      class={COMBOBOX_ITEM_CLASS}
      onSelect={() => choose(custom)}
    >
      <span class="min-w-0 flex-1 truncate">{useLabel(custom)}</span>
    </Command.Item>
  {/if}

  {#snippet status()}
    {#if loading}
      <p role="status" class={COMBOBOX_STATUS_CLASS}>
        <LoaderCircle class="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        {loadingLabel}
      </p>
    {:else if note !== null && typed === ""}
      <p role="status" class={COMBOBOX_STATUS_CLASS}>{note}</p>
    {/if}
  {/snippet}
</AppGithubTrustDialogCombobox>
