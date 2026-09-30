<script lang="ts">
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";

  interface Props {
    accessibleName: string;
  }

  const { accessibleName }: Props = $props();
</script>

<DropdownContextMenu.Button>
  {#snippet child({props})}
    <button
      type="button"
      class="shrink-0 rounded-full p-1 transition-colors hover:bg-muted-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={m.settings_agents_account_actions_label({ account: accessibleName })}
      {...props}
    >
      <Ellipsis class="size-4 shrink-0 text-muted-foreground transition-colors" />
    </button>
  {/snippet}
</DropdownContextMenu.Button>
