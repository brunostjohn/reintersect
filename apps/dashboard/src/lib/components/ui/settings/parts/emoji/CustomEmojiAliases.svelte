<script lang="ts">
  import type { CustomEmojiRecord } from "@reintersect/tiptap-svelte";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { CUSTOM_EMOJI_NAME_MAX_LENGTH } from "@reintersect/effect/schema";
  import { isStandardEmojiShortcode } from "@reintersect/tiptap/isomorphic/emoji";
  import { Badge, cn } from "@reintersect/ui";
  import { Option } from "effect";
  import CustomEmojiAliasesOverlay from "./CustomEmojiAliasesOverlay.svelte";
  import {
    CUSTOM_EMOJI_ALIAS_ISSUE_COPY,
    normalizeCustomEmojiName,
    validateCustomEmojiAlias,
  } from "./customEmojiName";

  interface Props {
    row: CustomEmojiRecord;
    manageable: boolean;
    adding: boolean;
    takenNames: ReadonlySet<string>;
    onCancel: () => void;
    onAdd: (name: string) => void;
    onRemove: (name: string) => void;
  }

  const { row, manageable, adding, takenNames, onCancel, onAdd, onRemove }: Props = $props();

  const COLLAPSE_AT = 4;
  const INLINE_WHEN_COLLAPSED = 2;

  let draft = $state("");
  let open = $state(false);

  const collapsed = $derived(row.aliases.length >= COLLAPSE_AT || open);
  const popoverOpen = $derived(open || (adding && row.aliases.length >= COLLAPSE_AT));
  const inlineAliases = $derived(
    collapsed ? row.aliases.slice(0, INLINE_WHEN_COLLAPSED) : row.aliases,
  );

  const draftIssue = $derived(
    draft.length > 0
      ? validateCustomEmojiAlias({
          name: draft,
          takenNames,
          isReserved: isStandardEmojiShortcode,
          aliasCount: row.aliases.length,
        })
      : Option.none(),
  );
  const issueId = $derived(`custom-emoji-alias-${row.id}`);

  const cancel = () => {
    draft = "";
    onCancel();
  };

  const save = () => {
    const name = normalizeCustomEmojiName(draft);

    if (name.length === 0) {
      cancel();
      return;
    }
    if (Option.isSome(draftIssue)) return;

    draft = "";
    onAdd(name);
  };

  const handleKeydown = (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault();
      save();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      cancel();
    }
  };

  const focusOnMount = (node: HTMLElement) => {
    node.focus();
  };

  const remove = (alias: string) => {
    open = popoverOpen;
    onRemove(alias);
  };

  const setPopoverOpen = (next: boolean) => {
    open = next;
    if (!next && adding) onCancel();
  };

  const addFromPopover = (name: string) => {
    open = true;
    onAdd(name);
  };
</script>

{#snippet chip(alias: string, touch = false)}
  <Badge
    variant="outline"
    class={cn(
      "shrink-0 gap-0.5 px-2 py-0 font-mono text-[13px] font-normal text-muted-foreground",
      touch && "gap-1 px-2.5 py-1 text-sm",
    )}
  >
    :{alias}:
    {#if manageable}
      <button
        type="button"
        class={cn(
          "-mr-1 flex size-4 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          touch && "-mr-1.5 size-7",
        )}
        aria-label={m.settings_workspace_emoji_alias_remove_label({ shortcode: `:${alias}:` })}
        onclick={() => remove(alias)}
      >
        <X class="size-3" />
      </button>
    {/if}
  </Badge>
{/snippet}

{#each inlineAliases as alias (alias)}
  {@render chip(alias)}
{/each}

{#if collapsed}
  <CustomEmojiAliasesOverlay
    {row}
    {manageable}
    open={popoverOpen}
    focusInput={adding}
    hiddenCount={row.aliases.length - inlineAliases.length}
    {takenNames}
    {chip}
    onOpenChange={setPopoverOpen}
    onAdd={addFromPopover}
  />
{:else if adding}
  <span class="max-w-full shrink-0 font-mono text-[13px] text-foreground">
    :<input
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
      onblur={cancel}
      {@attach focusOnMount}
    >:
  </span>
  {#if Option.isSome(draftIssue)}
    <p id={issueId} class="w-full text-[13px] text-destructive" role="alert">
      {CUSTOM_EMOJI_ALIAS_ISSUE_COPY[draftIssue.value]}
    </p>
  {/if}
{/if}
