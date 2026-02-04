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
      class="group flex aspect-square size-7 items-center justify-center rounded-full transition-colors hover:bg-muted hover:text-foreground"
    >
      <Ellipsis class="!size-4 text-muted-foreground hover:text-foreground" />
    </button>
  {/snippet}
</DropdownContextMenu.Button>
