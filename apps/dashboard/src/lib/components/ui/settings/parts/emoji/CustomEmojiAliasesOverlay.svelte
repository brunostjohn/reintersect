<script lang="ts">
  import type { CustomEmojiRecord } from "@reintersect/tiptap-svelte";
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import {
    CUSTOM_EMOJI_ALIAS_LIMIT,
    CUSTOM_EMOJI_NAME_MAX_LENGTH,
  } from "@reintersect/effect/schema";
  import { isStandardEmojiShortcode } from "@reintersect/tiptap/isomorphic/emoji";
  import { Button, Drawer, IsPhone, Popover } from "@reintersect/ui";
  import { Option } from "effect";
  import {
    CUSTOM_EMOJI_ALIAS_ISSUE_COPY,
    normalizeCustomEmojiName,
    validateCustomEmojiAlias,
  } from "./customEmojiName";
  import { useCustomEmojiNameCheck } from "./customEmojiNameCheck.svelte";

  interface Props {
    row: CustomEmojiRecord;
    manageable: boolean;
    open: boolean;
    focusInput: boolean;
    hiddenCount: number;
    chip: Snippet<[alias: string, touch?: boolean]>;
    onOpenChange: (open: boolean) => void;
    onAdd: (name: string) => void;
  }

  const { row, manageable, open, focusInput, hiddenCount, chip, onOpenChange, onAdd }: Props =
    $props();

  const isPhone = new IsPhone();

  let draft = $state("");
  let input = $state<HTMLInputElement | null>(null);

  const nameCheck = useCustomEmojiNameCheck(() => ({
    draft: draft.length > 0 ? draft : undefined,
  }));

  const aliasesFull = $derived(row.aliases.length >= CUSTOM_EMOJI_ALIAS_LIMIT);
  const draftIssue = $derived(
    draft.length > 0
      ? validateCustomEmojiAlias({
          name: draft,
          isReserved: isStandardEmojiShortcode,
          isTaken: nameCheck.isTaken,
          aliasCount: row.aliases.length,
        })
      : Option.none(),
  );
  const canSave = $derived(normalizeCustomEmojiName(draft).length > 0 && Option.isNone(draftIssue));
  const issueId = $derived(`custom-emoji-overlay-alias-${row.id}`);
  const triggerLabel = $derived(
    hiddenCount === 0
      ? m.settings_workspace_emoji_aliases_all()
      : m.settings_workspace_emoji_aliases_more({ count: hiddenCount }),
  );
  const triggerAriaLabel = $derived(
    m.settings_workspace_emoji_aliases_show_all_label({
      count: row.aliases.length,
      shortcode: `:${row.name}:`,
    }),
  );

  const setOpen = (next: boolean) => {
    if (!next) draft = "";
    onOpenChange(next);
  };

  const save = () => {
    if (!canSave) return;

    const name = normalizeCustomEmojiName(draft);

    draft = "";
    onAdd(name);
  };

  const handleKeydown = (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault();
      nameCheck.whenSettled(save);
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    }
  };

  const handleSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    nameCheck.whenSettled(save);
  };

  const handleOpenAutoFocus = (event: Event) => {
    if (!focusInput || input === null) return;

    event.preventDefault();
    input.focus();
  };
</script>

{#snippet issue(className: string)}
  {#if Option.isSome(draftIssue)}
    <p id={issueId} class={className} role="alert">
      {CUSTOM_EMOJI_ALIAS_ISSUE_COPY[draftIssue.value]}
    </p>
  {/if}
{/snippet}

{#if isPhone.current}
  <button
    type="button"
    class="inline-flex shrink-0 items-center rounded-full border px-2 py-0 font-mono text-[13px] text-foreground/80 transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    aria-label={triggerAriaLabel}
    aria-haspopup="dialog"
    aria-expanded={open}
    onclick={() => setOpen(true)}
  >
    {triggerLabel}
  </button>
  <Drawer.Root bind:open={() => open, setOpen}>
    <Drawer.Content class="max-h-[85dvh]" onOpenAutoFocus={handleOpenAutoFocus}>
      <Drawer.Header class="px-4 pb-2 pt-4 text-left">
        <Drawer.Title class="font-mono text-base font-semibold">
          {m.settings_workspace_emoji_aliases_title({ shortcode: `:${row.name}:` })}
        </Drawer.Title>
      </Drawer.Header>
      <div class="overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div class="flex flex-wrap gap-2">
          {#each row.aliases as alias (alias)}
            {@render chip(alias, true)}
          {/each}
        </div>
        {#if manageable && aliasesFull}
          <p class="mt-4 text-sm text-muted-foreground">
            {CUSTOM_EMOJI_ALIAS_ISSUE_COPY.limit}
          </p>
        {:else if manageable}
          <form class="mt-4 flex items-center gap-2" onsubmit={handleSubmit}>
            <label
              class="flex h-11 min-w-0 flex-1 items-center rounded-md border bg-background px-3 font-mono text-sm text-foreground focus-within:ring-2 focus-within:ring-ring"
            >
              :<input
                bind:this={input}
                bind:value={draft}
                placeholder="alias"
                aria-label={m.settings_workspace_emoji_alias_input_label({ shortcode: `:${row.name}:` })}
                aria-invalid={Option.isSome(draftIssue)}
                aria-describedby={Option.isSome(draftIssue) ? issueId : undefined}
                class="min-w-0 flex-1 border-0 bg-transparent p-0 text-sm text-foreground caret-foreground placeholder:text-muted-foreground/60 shadow-none outline-none ring-0 focus:outline-none focus-visible:ring-0"
                autocapitalize="none"
                autocomplete="off"
                enterkeyhint="done"
                spellcheck={false}
                maxlength={CUSTOM_EMOJI_NAME_MAX_LENGTH}
                onkeydown={handleKeydown}
              >:
            </label>
            <Button type="submit" size="lg" class="px-4" disabled={!canSave}
              >{m.common_actions_add()}</Button
            >
          </form>
          {@render issue("mt-2 text-sm text-destructive")}
        {/if}
      </div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Popover.Root bind:open={() => open, setOpen}>
    <Popover.Trigger>
      {#snippet child({ props })}
        <button
          {...props}
          type="button"
          class="inline-flex shrink-0 items-center rounded-full border px-2 py-0 font-mono text-[13px] text-foreground/80 transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={triggerAriaLabel}
        >
          {triggerLabel}
        </button>
      {/snippet}
    </Popover.Trigger>
    <Popover.Content
      align="start"
      class="w-72 rounded-xl p-3"
      onOpenAutoFocus={handleOpenAutoFocus}
    >
      <p class="text-[13px] text-muted-foreground">
        {m.settings_workspace_emoji_aliases_title({ shortcode: `:${row.name}:` })}
      </p>
      <div class="mt-2 flex max-h-56 flex-wrap gap-1.5 overflow-y-auto">
        {#each row.aliases as alias (alias)}
          {@render chip(alias)}
        {/each}
      </div>
      {#if manageable && aliasesFull}
        <p class="mt-3 text-[13px] text-muted-foreground">
          {CUSTOM_EMOJI_ALIAS_ISSUE_COPY.limit}
        </p>
      {:else if manageable}
        <div class="mt-3 font-mono text-[13px] text-foreground">
          :<input
            bind:this={input}
            bind:value={draft}
            placeholder="alias"
            aria-label={m.settings_workspace_emoji_alias_input_label({ shortcode: `:${row.name}:` })}
            aria-invalid={Option.isSome(draftIssue)}
            aria-describedby={Option.isSome(draftIssue) ? issueId : undefined}
            class="min-w-[5ch] max-w-[33ch] border-0 bg-transparent p-0 leading-[inherit] text-foreground caret-foreground placeholder:text-muted-foreground/60 shadow-none outline-none ring-0 [field-sizing:content] focus:outline-none focus-visible:ring-0"
            autocapitalize="none"
            autocomplete="off"
            spellcheck={false}
            maxlength={CUSTOM_EMOJI_NAME_MAX_LENGTH}
            size={Math.max(draft.length, 5)}
            onkeydown={handleKeydown}
          >:
        </div>
        {@render issue("mt-1 text-[13px] text-destructive")}
      {/if}
    </Popover.Content>
  </Popover.Root>
{/if}
