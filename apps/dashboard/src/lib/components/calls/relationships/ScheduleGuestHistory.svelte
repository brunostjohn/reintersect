<script lang="ts">
  import type { CircleRelationshipsSource } from "./types";
  import Brain from "@lucide/svelte/icons/brain";
  import { m } from "@reintersect/copy/messages";
  import { createQuery, keepPreviousData } from "@tanstack/svelte-query";
  import { Array, Order } from "effect";
  import { watch } from "runed";
  import { analytics } from "$lib/analytics";
  import { circleCallRelationships } from "$lib/components/calls/room/callApi";
  import { UNPERSISTED_QUERY_META } from "$lib/queryPersistence";
  import { scheduleGuestLines, scheduleLineText } from "./relationshipModel";

  interface Props {
    teamId: string;
    emails: readonly string[];
    enabled: boolean;
    source?: CircleRelationshipsSource;
  }

  const { teamId, emails, enabled, source }: Props = $props();

  const STALE_MS = 60_000;

  let reported = $state(false);

  const asked = $derived(
    Array.sort(
      Array.dedupe(Array.map(emails, (email) => email.trim().toLowerCase())),
      Order.string,
    ),
  );
  const query = createQuery(() => ({
    queryKey: ["circleCallRelationships", teamId, asked.join(",")],
    queryFn: () => (source ?? circleCallRelationships)({ teamId, emails: asked }),
    enabled: enabled && asked.length > 0,
    staleTime: STALE_MS,
    placeholderData: keepPreviousData,
    meta: UNPERSISTED_QUERY_META,
    refetchOnWindowFocus: false,
    retry: false,
  }));
  const lines = $derived(
    enabled && query.data ? scheduleGuestLines(query.data.relationships, emails) : [],
  );

  watch(
    () => lines.length,
    (count) => {
      if (reported || count === 0) return;

      reported = true;
      analytics.capture("call_relationship_shown", {
        relationship_surface: "schedule",
        line_count: count,
        overdue: Array.some(lines, ({ promise }) => promise?.overdue === true),
      });
    },
  );
</script>

{#if lines.length > 0}
  <ul class="flex flex-col gap-1" aria-label={m.common_labels_from_memory()}>
    {#each lines as line (line.email)}
      <li class="flex min-w-0 items-start gap-1.5 text-xs leading-4 text-muted-foreground">
        <span class="flex h-[1lh] shrink-0 items-center" aria-hidden="true">
          <Brain class="size-3" />
        </span>
        <span class="min-w-0 text-pretty [overflow-wrap:anywhere]">
          <span class="font-medium text-foreground/80">{line.name}</span>
          · {scheduleLineText(line)}
        </span>
      </li>
    {/each}
  </ul>
{/if}
