<script lang="ts">
  import * as Menu from "@reintersect/ui/components/DropdownContextMenu";
  import InlineLinkContextMenu from "./InlineLinkContextMenu.svelte";

  interface Props {
    href?: string;
    disabled?: boolean;
    onParentOpenChange?: (open: boolean) => void;
    onOpenChange?: (open: boolean) => void;
  }

  const { href, disabled, onOpenChange, onParentOpenChange }: Props = $props();
</script>

<Menu.ContextRoot onOpenChange={onParentOpenChange}>
  <Menu.Area disabled={disabled || !href}>
    <InlineLinkContextMenu {href} {disabled} {onOpenChange}>
      {#snippet children(props, menu)}
        <button {...props} type="button" data-testid="inline-link">
          Reference{@render menu()}
        </button>
      {/snippet}
    </InlineLinkContextMenu>
  </Menu.Area>
  <Menu.Content><Menu.Item>Parent action</Menu.Item></Menu.Content>
</Menu.ContextRoot>
