<script lang="ts">
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu, IsTabletOrBelow } from "@reintersect/ui";

  interface Props {
    href: string;
    separated?: boolean;
  }

  const { href, separated = true }: Props = $props();

  const tabletOrBelow = new IsTabletOrBelow();

  const openInNewTab = () => {
    window.open(new URL(href, window.location.origin), "_blank", "noopener");
  };
</script>

{#if !tabletOrBelow.current}
  <DropdownContextMenu.Item onSelect={openInNewTab} data-sidebar-open-in-new-tab="">
    <ExternalLink class="mr-2 size-4" />
    <span>{m.common_actions_open_in_new_tab()}</span>
  </DropdownContextMenu.Item>
  {#if separated}
    <DropdownContextMenu.Separator />
  {/if}
{/if}
