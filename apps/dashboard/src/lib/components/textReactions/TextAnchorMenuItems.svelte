<script lang="ts">
  import ReplyIcon from "@lucide/svelte/icons/reply";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { useSelectionAnchor } from "./selectionAnchor.svelte";

  const invocation = DropdownContextMenu.useContextMenuInvocation();
  const selectionAnchor = useSelectionAnchor();

  const current = $derived.by(() => {
    const range = invocation.current?.selection?.ranges[0];
    return range && selectionAnchor ? selectionAnchor.readRange(range) : null;
  });
  const canReact = $derived(current !== null && current.target.actions.canReact(current));
  const quote = $derived(current?.target.actions.quote);

  const handleReact = () => {
    if (current) selectionAnchor?.requestPicker(current);
  };

  const handleReply = () => {
    if (!(current && quote && selectionAnchor)) return;

    quote(selectionAnchor.resolve(current));
    selectionAnchor.clear();
    document.getSelection()?.removeAllRanges();
  };
</script>

<DropdownContextMenu.ContextOnly>
  {#if current && (canReact || quote)}
    {#if canReact}
      <DropdownContextMenu.Item closeOnSelect deferSelectUntilClosed onSelect={handleReact}>
        <SmilePlus class="mr-2 size-4" />
        {m.text_reactions_menu_react()}
      </DropdownContextMenu.Item>
    {/if}
    {#if quote}
      <DropdownContextMenu.Item closeOnSelect deferSelectUntilClosed onSelect={handleReply}>
        <ReplyIcon class="mr-2 size-4" />
        {m.text_reactions_menu_reply()}
      </DropdownContextMenu.Item>
    {/if}
    <DropdownContextMenu.Separator />
  {/if}
</DropdownContextMenu.ContextOnly>
