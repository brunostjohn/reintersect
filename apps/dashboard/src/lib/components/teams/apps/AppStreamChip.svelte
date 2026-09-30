<script lang="ts">
  import type { AppStream } from "./types";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";
  import { cn, DropdownContextMenu, IsPhone } from "@reintersect/ui";
  import { getInitialAppConversationPageQuery } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { AppStreamAvatar } from "$lib/components/identity";
  import { appStreamAvatar } from "$lib/identity/actorIdentity";
  import { INTENT_PREFETCH_TTL, usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import AppStreamChipMenu from "./AppStreamChipMenu.svelte";
  import { isRevoked, isSubscribed } from "./appConversation";

  interface Props {
    stream: AppStream;
    selected: boolean;
    count: number;
    teamSlug: string;
    teamId: string;
    onSelect: (streamId: string) => void;
  }

  const { stream, selected, count, teamSlug, teamId, onSelect }: Props = $props();

  const phone = new IsPhone();
  const intent = usePrefetchIntent();
  usePrefetch(() => ({
    queries: intent.active
      ? getInitialAppConversationPageQuery({
          teamId,
          appStreamId: stream.id,
          excludedStreamIds: [],
        })
      : undefined,
    ttl: INTENT_PREFETCH_TTL,
  }));

  let dropdownOpen = $state(false);
  let contextMenuOpen = $state(false);
  let chipElement = $state<HTMLDivElement | null>(null);

  const unsubscribed = $derived(!isSubscribed(stream));
  const revoked = $derived(isRevoked(stream));
  const countLabel = $derived(count > 99 ? "99+" : `${count}`);
</script>

<DropdownContextMenu.Root bind:dropdownOpen bind:contextMenuOpen exclusive>
  <DropdownContextMenu.Area class="flex shrink-0">
    <div
      bind:this={chipElement}
      class={cn(
        "flex h-8 shrink-0 items-center rounded-full border text-[13px] transition-colors",
        selected
          ? "border-foreground/20 bg-muted text-foreground"
          : "border-border/70 text-muted-foreground hover:bg-muted/40 hover:text-foreground",
        (unsubscribed || revoked) && "opacity-60",
      )}
    >
      <button
        type="button"
        aria-pressed={selected}
        class="flex h-full min-w-0 items-center gap-1.5 rounded-l-full pl-2.5 pr-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onclick={() => onSelect(stream.id)}
        {@attach intent.attach}
      >
        <AppStreamAvatar avatar={appStreamAvatar(stream)} class="size-4" />
        <span class="max-w-40 truncate">{stream.name}</span>
        {#if revoked}
          <span
            class="shrink-0 rounded-full bg-muted px-1.5 py-px text-[10px] font-medium leading-4 text-muted-foreground"
          >
            {m.common_status_revoked()}
          </span>
        {/if}
        {#if unsubscribed}
          <BellOff class="size-3 shrink-0" aria-label={m.circles_apps_chip_unsubscribed()} />
        {/if}
        {#if count > 0}
          <span class="text-[11px] tabular-nums text-muted-foreground">{countLabel}</span>
        {/if}
      </button>
      <DropdownContextMenu.Button>
        {#snippet child({ props })}
          <button
            {...props}
            type="button"
            aria-label={m.circles_apps_chip_options({ name: stream.name })}
            aria-haspopup="menu"
            aria-expanded={dropdownOpen}
            class="mr-1.5 flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronDown class="size-3" />
          </button>
        {/snippet}
      </DropdownContextMenu.Button>
    </div>
  </DropdownContextMenu.Area>

  <DropdownContextMenu.Content
    mobileAccessibleLabel={stream.name}
    dropdownCustomAnchor={chipElement}
    dropdownSideOffset={4}
    dropdownAlign="start"
    onCloseAutoFocus={(event) => {
      if (!phone.current) event.preventDefault();
    }}
  >
    {#if dropdownOpen || contextMenuOpen}
      <AppStreamChipMenu {stream} {teamSlug} />
    {/if}
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
