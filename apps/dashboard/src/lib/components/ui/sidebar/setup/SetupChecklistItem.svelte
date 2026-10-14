<script lang="ts">
  import type { SetupItem, SetupItemId } from "$lib/components/setup";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Sidebar } from "@reintersect/ui";
  import { labelSegments, SETUP_ITEM_ICONS } from "$lib/components/setup";

  interface Props {
    item: SetupItem;
    onSelect: (item: SetupItem, event: MouseEvent) => void;
    onSkip: (id: SetupItemId) => void;
  }

  const { item, onSelect, onSkip }: Props = $props();

  const sidebar = Sidebar.useSidebar();
  const Icon = $derived(SETUP_ITEM_ICONS[item.id]);
  const segments = $derived(labelSegments(item));

  const handleClick = (event: MouseEvent) => {
    onSelect(item, event);

    if (sidebar.isMobile) sidebar.setOpenMobile(false);
  };
</script>

<Sidebar.MenuItem>
  <Sidebar.MenuButton class="desktop:hover:bg-muted-foreground/25" data-setup-item={item.id}>
    {#snippet child({ props })}
      <a href={item.href} {...props} onclick={handleClick}>
        <Icon class="shrink-0 text-muted-foreground" aria-hidden="true" />
        <span>
          {segments.before}
          {#if segments.emoji}
            <span aria-hidden="true">{segments.emoji}&nbsp;</span>{segments.name}
          {/if}
        </span>
      </a>
    {/snippet}
  </Sidebar.MenuButton>
  <Sidebar.MenuAction
    showOnHover
    aria-label={m.sidebar_setup_skip_item({ label: item.label })}
    data-setup-skip={item.id}
    onclick={() => onSkip(item.id)}
  >
    <X />
  </Sidebar.MenuAction>
</Sidebar.MenuItem>
