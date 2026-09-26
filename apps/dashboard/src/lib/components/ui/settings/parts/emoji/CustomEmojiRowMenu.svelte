<script lang="ts">
  import type { CustomEmojiRecord } from "@reintersect/tiptap-svelte";
  import Copy from "@lucide/svelte/icons/copy";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import MessageSquareText from "@lucide/svelte/icons/message-square-text";
  import Pencil from "@lucide/svelte/icons/pencil";
  import Tag from "@lucide/svelte/icons/tag";
  import Trash from "@lucide/svelte/icons/trash-2";
  import { m } from "@reintersect/copy/messages";
  import { CUSTOM_EMOJI_ALIAS_LIMIT } from "@reintersect/effect/schema";
  import { Button, copyTextToClipboard, Dropdown } from "@reintersect/ui";
  import { toast } from "svelte-sonner";

  interface Props {
    row: CustomEmojiRecord;
    manageable: boolean;
    editing: boolean;
    onStartRename: () => void;
    onStartEditMeaning: () => void;
    onStartAddAlias: () => void;
    onRemove: () => void;
  }

  const {
    row,
    manageable,
    editing,
    onStartRename,
    onStartEditMeaning,
    onStartAddAlias,
    onRemove,
  }: Props = $props();

  let pendingEdit = $state<"rename" | "meaning" | "alias">();

  const shortcode = $derived(`:${row.name}:`);
  const aliasesFull = $derived(row.aliases.length >= CUSTOM_EMOJI_ALIAS_LIMIT);

  const handleCloseAutoFocus = (event: Event) => {
    if (pendingEdit === undefined && !editing) return;

    event.preventDefault();
    if (pendingEdit === "rename") onStartRename();
    if (pendingEdit === "meaning") onStartEditMeaning();
    if (pendingEdit === "alias") onStartAddAlias();
    pendingEdit = undefined;
  };

  const copyShortcode = () => {
    void copyTextToClipboard(shortcode).then(
      () => toast.success(m.common_status_copied()),
      () => toast.error(m.settings_workspace_emoji_copy_failed()),
    );
  };
</script>

<Dropdown.Root>
  <Dropdown.Trigger>
    {#snippet child({ props })}
      <Button
        {...props}
        variant="ghost"
        size="icon"
        class="size-8 shrink-0 rounded-full text-muted-foreground hover:text-foreground"
        aria-label={m.settings_workspace_emoji_options_label({ shortcode })}
      >
        <Ellipsis class="size-4" />
      </Button>
    {/snippet}
  </Dropdown.Trigger>
  <Dropdown.Content align="end" onCloseAutoFocus={handleCloseAutoFocus}>
    <Dropdown.Item class="gap-2" onSelect={copyShortcode}>
      <Copy />
      {m.common_actions_copy_shortcode({ shortcode })}
    </Dropdown.Item>
    {#if manageable}
      <Dropdown.Item class="gap-2" onSelect={() => (pendingEdit = "rename")}>
        <Pencil />
        {m.common_actions_rename()}
      </Dropdown.Item>
      <Dropdown.Item class="gap-2" onSelect={() => (pendingEdit = "meaning")}>
        <MessageSquareText />
        {m.settings_workspace_emoji_edit_meaning()}
      </Dropdown.Item>
      <Dropdown.Item class="gap-2" disabled={aliasesFull} onSelect={() => (pendingEdit = "alias")}>
        <Tag />
        {m.settings_workspace_emoji_add_alias()}
      </Dropdown.Item>
      <Dropdown.Separator />
      <Dropdown.Item
        class="gap-2 text-destructive data-[highlighted]:bg-destructive/10 data-[highlighted]:text-destructive dark:text-red-400 dark:data-[highlighted]:text-red-400"
        onSelect={onRemove}
      >
        <Trash />
        {m.common_actions_remove()}
      </Dropdown.Item>
    {/if}
  </Dropdown.Content>
</Dropdown.Root>
