<script lang="ts">
  import type { ZeroVirtualListController } from "$lib/components/zero";
  import type { AppConversation } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { EXCLUDED_APP_STREAMS_MAX, queries } from "@reintersect/zero";
  import { Array, Option, pipe } from "effect";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { analytics } from "$lib/analytics";
  import { useZeroQuery } from "$lib/components/zero";
  import { useCirclePermissions } from "$lib/hooks";
  import AppConversationList from "./AppConversationList.svelte";
  import AppStreamStrip from "./AppStreamStrip.svelte";
  import AppStreamsEmptyState from "./AppStreamsEmptyState.svelte";
  import { isRevoked, isSubscribed } from "./appConversation";
  import { useAppStreamUnseen } from "./useAppStreamUnseen.svelte";
  import { useAppStreamVisit } from "./useAppStreamVisit.svelte";

  interface Props {
    teamSlug: string;
  }

  const { teamSlug }: Props = $props();

  const permissions = useCirclePermissions(() => ({ slug: teamSlug }));

  let listController = $state.raw<ZeroVirtualListController<AppConversation>>();

  const circleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: teamSlug }));
  const circle = $derived(circleQuery.current?.slug === teamSlug ? circleQuery.current : undefined);
  const teamId = $derived(circle?.id ?? null);
  const isAdmin = $derived(permissions.hasRole(["owner", "admin"]));
  const myMembershipCreatedAt = $derived(permissions.member?.createdAt ?? null);

  const streamsQuery = useZeroQuery(() =>
    teamId ? queries.appStreams.forCircle({ teamId }) : undefined,
  );
  const streams = $derived(streamsQuery.current ?? []);

  const requestedStream = $derived(page.url.searchParams.get("stream"));
  const selectedStream = $derived(streams.find((stream) => stream.id === requestedStream));
  const selectedId = $derived(selectedStream?.id ?? null);
  const showAll = $derived(page.url.searchParams.get("scope") === "all");
  const excludedStreamIds = $derived(
    selectedId === null && !showAll
      ? Array.take(
          streams
            .filter((stream) => stream.subscriptions?.subscribed === false)
            .map(({ id }) => id),
          EXCLUDED_APP_STREAMS_MAX,
        )
      : [],
  );
  const throughActivityAt = $derived(
    pipe(
      listController?.loadedRows ?? [],
      Array.filterMap(({ lastAppActivityAt }) => Option.fromNullable(lastAppActivityAt)),
      Array.match({ onEmpty: () => null, onNonEmpty: (times) => Math.max(...times) }),
    ),
  );

  const unseen = useAppStreamUnseen(() => ({
    teamId,
    streams,
    myMembershipCreatedAt,
    selectedStreamId: selectedId,
  }));
  const visit = useAppStreamVisit(() => ({
    teamId,
    stream: selectedId,
    unseen: streamsQuery.complete && unseen.complete ? unseen.counts : undefined,
    throughActivityAt,
  }));

  const navigate = (stream: string | null, all: boolean) => {
    const url = new URL(page.url);
    url.searchParams.delete("stream");
    url.searchParams.delete("scope");
    if (stream !== null) url.searchParams.set("stream", stream);
    if (all) url.searchParams.set("scope", "all");

    void goto(url, { replaceState: true, keepFocus: true, noScroll: true });
  };

  const opened: { teamId: string | null } = { teamId: null };

  $effect(() => {
    if (teamId === null || opened.teamId === teamId) return;
    if (!(streamsQuery.complete && unseen.complete)) return;

    opened.teamId = teamId;
    analytics.capture("app_streams_opened", {
      target_circle_id: teamId,
      stream_count: streams.length,
      subscribed_count: streams.filter((stream) => isSubscribed(stream) && !isRevoked(stream))
        .length,
      unseen_count: unseen.total,
    });
  });
</script>

{#if circle}
  <div class="flex flex-col gap-3">
    {#if streamsQuery.error}
      <p class="py-10 text-center text-sm text-muted-foreground">{m.circles_apps_load_failed()}</p>
    {:else if streamsQuery.notFound && permissions.query.complete}
      <AppStreamsEmptyState {isAdmin} {teamSlug} />
    {:else if streams.length > 0 && teamId !== null}
      <AppStreamStrip
        {streams}
        {selectedId}
        {showAll}
        {teamSlug}
        countFor={visit.countFor}
        onSelect={(stream) => navigate(stream, showAll)}
        onToggleShowAll={() => navigate(null, !showAll)}
      />

      <AppConversationList
        bind:controller={listController}
        {teamId}
        {teamSlug}
        streamId={selectedId}
        streamName={selectedStream?.name ?? null}
        {showAll}
        {excludedStreamIds}
      />
    {/if}
  </div>
{/if}
