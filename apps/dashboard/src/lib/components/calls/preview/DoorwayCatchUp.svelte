<script lang="ts">
  import type { CallCatchUpLine } from "$lib/components/calls/types";
  import type { DoorwayLiveSource } from "./doorwayCatchUp";
  import ListChecks from "@lucide/svelte/icons/list-checks";
  import { m } from "@reintersect/copy/messages";
  import { cn, IsPhone } from "@reintersect/ui";
  import { createQuery } from "@tanstack/svelte-query";
  import { watch } from "runed";
  import { analytics } from "$lib/analytics";
  import { useCallRelationships } from "$lib/components/calls/relationships/callRelationships.svelte";
  import DoorwayRelationship from "$lib/components/calls/relationships/DoorwayRelationship.svelte";
  import { doorwayLineCount } from "$lib/components/calls/relationships/relationshipModel";
  import { createMemberCallApi } from "$lib/components/calls/room/callApi";
  import CatchUpBody from "$lib/components/calls/stage/live/CatchUpBody.svelte";
  import { UNPERSISTED_QUERY_META } from "$lib/queryPersistence";
  import { doorwayCatchUp, doorwayStillOpen } from "./doorwayCatchUp";

  interface Props {
    callId: string;
    selfMemberId: string;
    source?: DoorwayLiveSource;
    live?: boolean;
  }

  const { callId, selfMemberId, source, live = true }: Props = $props();

  const isPhone = new IsPhone();
  const relationships = useCallRelationships();

  const memberLive: DoorwayLiveSource = (id) => createMemberCallApi({ callId: id }).live();

  const query = createQuery(() => ({
    queryKey: ["callDoorwayCatchUp", callId],
    queryFn: () => (source ?? memberLive)(callId),
    enabled: live,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    meta: UNPERSISTED_QUERY_META,
    refetchOnWindowFocus: false,
    retry: false,
  }));

  const catchUp = $derived(live && query.data ? doorwayCatchUp(query.data, selfMemberId) : null);
  const stillOpen = $derived(live && query.data ? doorwayStillOpen(query.data) : 0);
  const known = $derived(relationships?.doorway ?? null);

  const opened = (line: CallCatchUpLine) =>
    analytics.capture("call_catch_up_opened", { call_id: callId, kind: line.kind });

  watch(
    () => catchUp,
    (shown, before) => {
      if (shown === null || before != null) return;

      analytics.capture("call_catch_up_shown", {
        call_id: callId,
        catch_up_surface: "doorway",
        line_count: shown.lines.length,
      });
    },
  );

  watch(
    () => known,
    (shown, before) => {
      if (shown === null || before != null) return;

      analytics.capture("call_relationship_shown", {
        relationship_surface: "doorway",
        line_count: doorwayLineCount(shown),
        overdue: shown.theirs?.overdue === true || shown.ours?.overdue === true,
      });
    },
  );
</script>

{#if catchUp || stillOpen > 0 || known}
  <div
    class="min-h-0 w-full max-w-md overflow-y-auto overscroll-contain rounded-xl border border-card-foreground/15 bg-primary-foreground/85 p-3 text-left text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
    role="status"
    aria-live="polite"
  >
    {#if catchUp}
      <CatchUpBody
        {catchUp}
        title={m.calls_catchup_doorway_title()}
        onOpen={opened}
        collapsed={isPhone.current}
      />
    {/if}

    {#if stillOpen > 0}
      <p
        class={cn(
          "flex items-start gap-2 text-[13px] leading-snug text-muted-foreground",
          catchUp && "mt-3 border-t border-card-foreground/10 pt-3",
        )}
      >
        <span class="flex h-[1lh] shrink-0 items-center" aria-hidden="true">
          <ListChecks class="size-3.5" />
        </span>
        {m.calls_catchup_doorway_still_open({ count: stillOpen })}
      </p>
    {/if}

    {#if known}
      <div
        class={cn(
          (catchUp || stillOpen > 0) && "mt-3 border-t border-card-foreground/10 pt-3",
        )}
      >
        <DoorwayRelationship relationship={known} />
      </div>
    {/if}
  </div>
{/if}
