<script lang="ts">
  import { DropdownContextMenu } from "@reintersect/ui";
  import { Ellipsis } from "@reintersect/ui/icons";
  interface Props {}

  const {}: Props = $props();
</script>

<DropdownContextMenu.Button>
  {#snippet child({ props: dropdownProps })}
    <button
      {...dropdownProps}
      class="hover:text-foreground hover:bg-muted group flex aspect-square size-7 items-center justify-center rounded-full transition-colors"
    >
      <Ellipsis class="text-muted-foreground hover:text-foreground !size-4" />
    </button>
  {/snippet}
</DropdownContextMenu.Button>
