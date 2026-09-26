<script lang="ts">
  import ReplyIcon from "@lucide/svelte/icons/reply";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { useQuoteComposer } from "$lib/components/teams/postView/quoteComposer.svelte";
  import { buildQuoteFromSelection, quoteComposerTarget } from "./quoteFromSelection";
  import { useSelectionAnchor } from "./selectionAnchor.svelte";
  import { readRangeAnchor } from "./selectionSnap.ts";

  const invocation = DropdownContextMenu.useContextMenuInvocation();
  const selectionAnchor = useSelectionAnchor();
  const quoteComposer = useQuoteComposer();

  const current = $derived.by(() => {
    const range = invocation.current?.selection?.ranges[0];
    return range ? readRangeAnchor(range) : null;
  });

  const handleReact = () => {
    if (current) selectionAnchor?.requestPicker(current);
  };

  const handleReply = () => {
    if (!(current && quoteComposer && selectionAnchor)) return;

    const resolved = selectionAnchor.resolve(current);

    quoteComposer.insertQuote(
      quoteComposerTarget(resolved.target),
      buildQuoteFromSelection({ current: resolved, type: "comments" }),
    );
    selectionAnchor.clear();
    document.getSelection()?.removeAllRanges();
  };
</script>

<DropdownContextMenu.ContextOnly>
  {#if current && quoteComposer && selectionAnchor}
    <DropdownContextMenu.Item closeOnSelect deferSelectUntilClosed onSelect={handleReact}>
      <SmilePlus class="mr-2 size-4" />
      {m.text_reactions_menu_react()}
    </DropdownContextMenu.Item>
    <DropdownContextMenu.Item closeOnSelect deferSelectUntilClosed onSelect={handleReply}>
      <ReplyIcon class="mr-2 size-4" />
      {m.text_reactions_menu_reply()}
    </DropdownContextMenu.Item>
    <DropdownContextMenu.Separator />
  {/if}
</DropdownContextMenu.ContextOnly>
