<script lang="ts">
  import * as DropdownContextMenu from "./";
  import InvocationItem from "./InvocationItem.test.svelte";
  import InvocationProbe from "./InvocationProbe.test.svelte";

  interface Props {
    shouldOpen?: (event: MouseEvent) => boolean;
    onOpenChange?: (open: boolean) => void;
  }

  const { shouldOpen, onOpenChange }: Props = $props();
</script>

<DropdownContextMenu.ContextRoot {onOpenChange}>
  <DropdownContextMenu.Area {shouldOpen}>
    <span data-testid="context-target">Target</span>
  </DropdownContextMenu.Area>

  <DropdownContextMenu.Content> <InvocationItem /> </DropdownContextMenu.Content>

  <InvocationProbe />
</DropdownContextMenu.ContextRoot>
