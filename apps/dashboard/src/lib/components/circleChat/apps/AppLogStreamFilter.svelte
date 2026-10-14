<script module lang="ts">
  const MAX_STACKED_AVATARS = 3;

  const BELL_ITEM_CLASS = "shrink-0 max-md:w-auto [&_[data-slot=checkbox-indicator]]:hidden";
</script>

<script lang="ts">
  import type { AppStream } from "$lib/components/teams/apps/types";
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, DropdownContextMenu } from "@reintersect/ui";
  import { AppStreamAvatar } from "$lib/components/identity";
  import { isRevoked } from "$lib/components/teams/apps/appConversation";
  import { unseenLabel } from "$lib/components/teams/apps/unseen";
  import { appStreamAvatar } from "$lib/identity/actorIdentity";
  import { useAppStreamSubscriptions } from "./appStreamSubscriptions.svelte";

  interface Props {
    streams: ReadonlyArray<AppStream>;
    selected: ReadonlyArray<string>;
    countFor: (streamId: string) => number;
    ontoggle: (streamId: string) => void;
    onclear: () => void;
  }

  const { streams, selected, countFor, ontoggle, onclear }: Props = $props();

  const subscriptions = useAppStreamSubscriptions();

  const chosen = $derived(streams.filter(({ id }) => selected.includes(id)));
  const label = $derived.by(() => {
    const [only] = chosen;

    if (only === undefined) return m.circles_apps_filter_all();

    return chosen.length === 1 ? only.name : m.circles_apps_filter_count({ count: chosen.length });
  });
</script>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area>
    <DropdownContextMenu.Button>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          class={cn(
            "-ms-1.5 h-8 min-w-0 shrink gap-1.5 rounded-md px-2.5 text-[13px] font-medium [@media(pointer:coarse)]:h-9",
            chosen.length === 0
              ? "text-muted-foreground hover:text-foreground"
              : "bg-muted text-foreground hover:bg-muted",
          )}
          aria-label={m.circles_apps_filter_label()}
          data-app-log-stream-filter={chosen.length === 0 ? "all" : chosen.length}
        >
          {#if chosen.length > 0}
            <span class="flex shrink-0 items-center -space-x-1" aria-hidden="true">
              {#each chosen.slice(0, MAX_STACKED_AVATARS) as stream (stream.id)}
                <AppStreamAvatar
                  avatar={appStreamAvatar(stream)}
                  class="size-4 rounded-full ring-2 ring-muted"
                />
              {/each}
            </span>
          {/if}
          <span class="max-w-[9rem] truncate">{label}</span>
          <ChevronDown class="size-3.5 shrink-0 text-muted-foreground" />
        </Button>
      {/snippet}
    </DropdownContextMenu.Button>
  </DropdownContextMenu.Area>

  <DropdownContextMenu.Content
    mobileAccessibleLabel={m.circles_apps_filter_label()}
    dropdownAlign="start"
    dropdownSideOffset={6}
    dropdownClass="max-h-96 min-w-64 overflow-y-auto"
  >
    <DropdownContextMenu.CheckboxItem
      checked={selected.length === 0}
      textValue={m.circles_apps_filter_all()}
      onCheckedChange={onclear}
    >
      <span class="min-w-0 flex-1 truncate">{m.circles_apps_filter_all()}</span>
    </DropdownContextMenu.CheckboxItem>

    <DropdownContextMenu.Separator />

    {#each streams as stream (stream.id)}
      {@const count = countFor(stream.id)}
      {@const subscribed = subscriptions.isSubscribed(stream.id)}

      <div class="flex items-center gap-0.5" data-app-log-stream-option={stream.id}>
        <DropdownContextMenu.CheckboxItem
          checked={selected.includes(stream.id)}
          textValue={stream.name}
          class="min-w-0 flex-1 gap-2 max-md:w-auto"
          onCheckedChange={() => ontoggle(stream.id)}
        >
          <AppStreamAvatar avatar={appStreamAvatar(stream)} class="size-4 max-md:size-5" />
          <span class="min-w-0 flex-1 truncate">{stream.name}</span>
          {#if isRevoked(stream)}
            <span
              class="shrink-0 rounded-full bg-muted px-1.5 py-px text-[10px] font-medium leading-4 text-muted-foreground"
            >
              {m.common_status_revoked()}
            </span>
          {/if}
          {#if count > 0}
            <span
              class="shrink-0 text-[11px] tabular-nums text-muted-foreground"
              aria-hidden="true"
            >
              {unseenLabel(count)}
            </span>
            <span class="sr-only">{m.circles_apps_log_new_count({ count })}</span>
          {/if}
        </DropdownContextMenu.CheckboxItem>

        {#if subscriptions.canSubscribe(stream.id)}
          <DropdownContextMenu.CheckboxItem
            checked={subscribed}
            textValue={m.circles_apps_filter_stream_subscribed({ name: stream.name })}
            class={BELL_ITEM_CLASS}
            onCheckedChange={() => subscriptions.toggle(stream.id)}
          >
            {#if subscribed}
              <Bell class="text-foreground/70" aria-hidden="true" />
            {:else}
              <BellOff class="text-muted-foreground" aria-hidden="true" />
            {/if}
            <span class="sr-only"
              >{m.circles_apps_filter_stream_subscribed({ name: stream.name })}</span
            >
          </DropdownContextMenu.CheckboxItem>
        {:else}
          <span class="w-[30px] shrink-0 max-md:w-11" aria-hidden="true"></span>
        {/if}
      </div>
    {/each}
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
