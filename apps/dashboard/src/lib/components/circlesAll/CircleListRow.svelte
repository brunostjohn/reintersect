<script lang="ts">
  import type { OwnConnectPeer } from "@reintersect/connect-svelte/connectIdentity";
  import type { CircleRowLine } from "./circlesAllRows";
  import type { CirclesAllSignal } from "./types";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Pin from "@lucide/svelte/icons/pin";
  import ConnectPeerLogo from "@reintersect/connect-svelte/components/ConnectPeerLogo";
  import { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
  import { m } from "@reintersect/copy/messages";
  import { circlePath } from "@reintersect/effect/schema";
  import { Checkbox, cn, DropdownContextMenu, mergeProps, relativeAge } from "@reintersect/ui";
  import CircleListMarks from "$lib/components/connect/CircleListMarks.svelte";
  import { circleConnectionMark } from "$lib/components/connect/circleConnectionMark";
  import CircleIntentPrefetch from "$lib/prefetches/CircleIntentPrefetch.svelte";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import { testIdProps } from "$lib/utils";
  import { type CircleMenuRow, useCircleListMenu } from "./circleListMenu.svelte";

  interface Props {
    signal: CirclesAllSignal;
    line: CircleRowLine;
    now: number;
    selecting: boolean;
    selected: boolean;
    connectPeer?: OwnConnectPeer;
    onToggleSelect: (teamId: string) => void;
  }

  const { signal, line, now, selecting, selected, connectPeer, onToggleSelect }: Props = $props();

  const menu = useCircleListMenu();
  const intent = usePrefetchIntent();

  const teamId = $derived(signal.teamId);
  const team = $derived(signal.team);
  const connection = $derived(connectPeer ? connectIdentity(connectPeer) : undefined);
  const counterpart = $derived(connection?.counterpart);
  const connectionMark = $derived(circleConnectionMark({ connection, external: team.external }));
  const strong = $derived(!signal.muted && (signal.hasNew || line.kind === "waiting"));
  const lineText = $derived.by(() => {
    if (line.kind === "waiting") {
      return line.title === null
        ? m.circles_all_reason_waiting_many({ count: line.count })
        : m.circles_all_reason_waiting({ title: line.title });
    }
    if (line.kind === "mentioned") return m.circles_all_reason_mentioned({ count: line.count });
    if (line.kind === "people" && line.others > 0) {
      return m.circles_all_discover_people({ name: line.name, count: line.others });
    }
    if (line.kind === "people") return m.circles_all_discover_person({ name: line.name });
    if (line.kind === "new" && line.count > 0)
      return m.circles_all_reason_new({ count: line.count });
    if (line.kind === "new") return m.circles_all_new_activity();

    return undefined;
  });
  const lastActive = $derived(
    signal.lastActivityAt === null ? undefined : relativeAge(signal.lastActivityAt, now, "narrow"),
  );
  const menuShown = $derived(menu.isOpenFor(teamId));

  const menuRow: CircleMenuRow = {
    get signal() {
      return signal;
    },
  };

  $effect(() => menu.register(teamId, () => menuRow));
</script>

{#if intent.active && !selecting}
  <CircleIntentPrefetch slug={team.slug} {teamId} />
{/if}

<div class="@container" data-circle-row={teamId} {...testIdProps("circlesAllRow")}>
  <div
    class={cn(
      "group/circle-row relative -mx-3 flex min-h-10 items-center gap-3 rounded-md px-3 transition-colors hover:bg-muted/50",
      (selected || menuShown) && "bg-muted/50",
    )}
  >
    {#if selecting}
      <Checkbox
        checked={selected}
        onCheckedChange={() => onToggleSelect(signal.teamId)}
        aria-label={m.circles_all_select_circle({ name: team.name })}
      />
    {/if}
    <a
      href={circlePath({ teamSlug: team.slug })}
      class="flex min-w-0 flex-1 items-center gap-3 py-2"
      onclick={(event) => {
        if (!selecting) return;
        event.preventDefault();
        onToggleSelect(signal.teamId);
      }}
      {@attach intent.attach}
    >
      <span class="flex size-5 shrink-0 items-center justify-center" aria-hidden="true">
        {#if counterpart}
          <ConnectPeerLogo
            id={counterpart.id}
            organizationId={counterpart.organizationId}
            name={counterpart.displayName}
            avatarUrl={counterpart.avatarUrl}
            class="size-4"
            fallbackClass="text-[7px]"
          />
        {:else}
          {team.emoji}
        {/if}
      </span>
      <span class="flex min-w-0 flex-1 flex-col @md:flex-row @md:items-center @md:gap-2">
        <span class="flex min-w-0 items-center gap-2">
          <span
            class={cn(
              "min-w-0 truncate text-sm",
              strong && "font-medium",
              signal.muted && "text-muted-foreground",
            )}
          >
            {counterpart?.displayName ?? team.name}
          </span>
          {#if signal.hasNew && !signal.muted}
            <span class="size-2 shrink-0 rounded-full bg-brand-500" aria-hidden="true"></span>
          {/if}
        </span>
        {#if lineText}
          <span class="min-w-0 truncate text-[13px] text-muted-foreground">{lineText}</span>
        {/if}
      </span>
      <span class="flex shrink-0 items-center gap-1.5 text-muted-foreground">
        {#if signal.pinPosition !== null}
          <Pin class="size-3" aria-label={m.circles_all_pinned()} />
        {/if}
        {#if signal.muted}
          <BellOff class="size-3" aria-label={m.circles_all_muted()} />
        {/if}
        <CircleListMarks visibility={team.visibility} connection={connectionMark} />
        {#if !signal.joined && team.visibility === "public"}
          <span class="text-[11px] font-medium">{m.circles_all_not_joined()}</span>
        {/if}
        {#if lastActive}
          <span class="w-14 text-right text-[11px] tabular-nums">{lastActive}</span>
        {/if}
      </span>
    </a>
    {#if !selecting}
      <DropdownContextMenu.Button>
        {#snippet child({ props })}
          <button
            {...mergeProps({ onclick: () => menu.openFrom(teamId) }, props)}
            type="button"
            class={cn(
              "flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
              menuShown && "bg-muted text-foreground",
            )}
            aria-label={m.circles_all_row_options({ name: team.name })}
          >
            <Ellipsis class="size-4" />
          </button>
        {/snippet}
      </DropdownContextMenu.Button>
    {/if}
  </div>
</div>
