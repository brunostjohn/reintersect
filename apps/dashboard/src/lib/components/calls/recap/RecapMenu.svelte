<script lang="ts">
  import type { RecapListView } from "@reintersect/recap-svelte";
  import AudioLines from "@lucide/svelte/icons/audio-lines";
  import Copy from "@lucide/svelte/icons/copy";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Link from "@lucide/svelte/icons/link";
  import Mail from "@lucide/svelte/icons/mail";
  import MessagesSquare from "@lucide/svelte/icons/messages-square";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { m } from "@reintersect/copy/messages";
  import { Button, DropdownContextMenu } from "@reintersect/ui";

  interface Props {
    canCopyMarkdown: boolean;
    onCopyMarkdown: () => void;
    onCopyLink: () => void;
    onPanel?: (view: RecapListView) => void;
    followUp?: { readonly pending: boolean; readonly onSelect: () => void };
    onDelete?: () => void;
  }

  const { canCopyMarkdown, onCopyMarkdown, onCopyLink, onPanel, followUp, onDelete }: Props =
    $props();
</script>

<DropdownContextMenu.Root exclusive>
  <DropdownContextMenu.Area>
    <DropdownContextMenu.Button>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          size="icon"
          aria-label={m.calls_recap_menu_actions_label()}
          class="size-6 shrink-0 rounded-md text-muted-foreground"
        >
          <Ellipsis class="size-4" />
        </Button>
      {/snippet}
    </DropdownContextMenu.Button>
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content
    mobileAccessibleLabel={m.calls_recap_menu_actions_label()}
    dropdownAlign="end"
  >
    {#if onPanel}
      <DropdownContextMenu.Item onSelect={() => onPanel("transcript")}>
        <AudioLines class="mr-2 size-4" />
        {m.calls_recap_transcript_label()}
      </DropdownContextMenu.Item>
      <DropdownContextMenu.Item onSelect={() => onPanel("chat")}>
        <MessagesSquare class="mr-2 size-4" />
        {m.calls_recap_chat_label()}
      </DropdownContextMenu.Item>
    {/if}
    {#if followUp}
      <DropdownContextMenu.Item disabled={followUp.pending} onSelect={followUp.onSelect}>
        <Mail class="mr-2 size-4" />
        {m.calls_recap_followup_action()}
      </DropdownContextMenu.Item>
    {/if}
    {#if onPanel || followUp}
      <DropdownContextMenu.Separator />
    {/if}
    <DropdownContextMenu.Item disabled={!canCopyMarkdown} onSelect={onCopyMarkdown}>
      <Copy class="mr-2 size-4" />
      {m.calls_recap_menu_copy_markdown()}
    </DropdownContextMenu.Item>
    <DropdownContextMenu.Item onSelect={onCopyLink}>
      <Link class="mr-2 size-4" />
      {m.common_actions_copy_link()}
    </DropdownContextMenu.Item>
    {#if onDelete}
      <DropdownContextMenu.Separator />
      <DropdownContextMenu.Item destructive onSelect={onDelete}>
        <Trash2 class="mr-2 size-4" />
        {m.calls_recap_menu_delete()}
      </DropdownContextMenu.Item>
    {/if}
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
