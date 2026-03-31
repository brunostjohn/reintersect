<script lang="ts">
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { DropdownContextMenu } from "@reintersect/ui";

  interface Props {
    postId: string;
    teamSlug: string;
  }

  const { postId, teamSlug }: Props = $props();
</script>

<DropdownContextMenu.Button>
  {#snippet child({ props: dropdownProps })}
    <button
      {...dropdownProps}
      type="button"
      class="group flex aspect-square size-7 items-center justify-center rounded-full transition-colors hover:bg-muted hover:text-foreground"
    >
      <Ellipsis class="!size-4 text-muted-foreground hover:text-foreground" />
    </button>
  {/snippet}
</DropdownContextMenu.Button>
