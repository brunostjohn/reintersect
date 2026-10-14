<script lang="ts">
  import type { CustomEmojiRecord } from "@reintersect/tiptap-svelte";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Badge, cn } from "@reintersect/ui";
  import CustomEmojiAliasesOverlay from "./CustomEmojiAliasesOverlay.svelte";
  import CustomEmojiAliasInput from "./CustomEmojiAliasInput.svelte";

  interface Props {
    row: CustomEmojiRecord;
    manageable: boolean;
    adding: boolean;
    onCancel: () => void;
    onAdd: (name: string) => void;
    onRemove: (name: string) => void;
  }

  const { row, manageable, adding, onCancel, onAdd, onRemove }: Props = $props();

  const COLLAPSE_AT = 4;
  const INLINE_WHEN_COLLAPSED = 2;

  let open = $state(false);

  const collapsed = $derived(row.aliases.length >= COLLAPSE_AT || open);
  const popoverOpen = $derived(open || (adding && row.aliases.length >= COLLAPSE_AT));
  const inlineAliases = $derived(
    collapsed ? row.aliases.slice(0, INLINE_WHEN_COLLAPSED) : row.aliases,
  );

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
    {chip}
    onOpenChange={setPopoverOpen}
    onAdd={addFromPopover}
  />
{:else if adding}
  <CustomEmojiAliasInput {row} {onCancel} {onAdd} />
{/if}
