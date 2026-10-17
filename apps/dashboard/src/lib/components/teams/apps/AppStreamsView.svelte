<script lang="ts">
  import type { ZeroVirtualListController } from "$lib/components/zero";
  import type { AppConversation } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import { appActivityAt } from "@reintersect/zero/helpers";
  import { Array, Option, pipe } from "effect";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { analytics } from "$lib/analytics";
  import { useZeroQuery } from "$lib/components/zero";
  import { useCircle, useCirclePermissions } from "$lib/hooks";
  import { useAppConversationPrefetch } from "$lib/prefetches/useAppConversationPrefetch.svelte";
  import { useAppStartup, useAppStartupReady } from "$lib/stores/appStartup.svelte";
  import AppConversationList from "./AppConversationList.svelte";
  import AppConversationPreviewSkeleton from "./AppConversationPreviewSkeleton.svelte";
  import AppStreamStrip from "./AppStreamStrip.svelte";
  import AppStreamsEmptyState from "./AppStreamsEmptyState.svelte";
  import { isRevoked, isSubscribed } from "./appConversation";
  import { appStreamScope } from "./appStreamScope";
  import { useAppStreamUnseen } from "./useAppStreamUnseen.svelte";
  import { useAppStreamVisit } from "./useAppStreamVisit.svelte";

  interface Props {
    teamSlug: string;
  }

  const { teamSlug }: Props = $props();

  const startup = useAppStartup();
  const permissions = useCirclePermissions(() => ({ slug: teamSlug }));

  let listController = $state.raw<ZeroVirtualListController<AppConversation>>();

  const circleState = useCircle(() => teamSlug);
  const circle = $derived(circleState.circle);
  const teamId = $derived(circle?.id ?? null);
  const isAdmin = $derived(permissions.hasRole(["owner", "admin"]));
  const myMembershipCreatedAt = $derived(permissions.member?.createdAt ?? null);

  const streamsQuery = useZeroQuery(() =>
    teamId ? queries.appStreams.forCircle({ teamId }) : undefined,
  );
  const streams = $derived(streamsQuery.current ?? []);

  const requestedStream = $derived(page.url.searchParams.get("stream"));
  const showAll = $derived(page.url.searchParams.get("scope") === "all");
  const scope = $derived(
    streamsQuery.complete && !streamsQuery.stale
      ? appStreamScope({ streams, requestedStreamId: requestedStream, showAll })
      : undefined,
  );
  const entry = useAppConversationPrefetch(() => ({
    target: teamId ? { teamId, streamId: requestedStream, showAll } : undefined,
    ttl: "1m",
  }));

  useAppStartupReady(() => {
    const query = circleState.thisCircleQuery;
    if (query.error || query.notFound) return true;
    if (!query.complete || query.stale || !entry.ready) return false;
    if (streamsQuery.error) return true;
    if (streamsQuery.notFound)
      return permissions.query.complete || Boolean(permissions.query.error);
    return Boolean(
      listController && !listController.openingPending && !listController.navigationPending,
    );
  }, "appStreams");

  const selectedId = $derived(scope?.appStreamId ?? null);
  const selectedStream = $derived(streams.find((stream) => stream.id === selectedId));
  const throughActivityAt = $derived(
    pipe(
      listController?.loadedRows ?? [],
      Array.filterMap((row) => Option.fromNullable(appActivityAt(row))),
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
    streams: selectedId === null ? null : [selectedId],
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
    if (startup?.pending) return;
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
    {:else if streamsQuery.notFound && (permissions.query.complete || permissions.query.error)}
      <AppStreamsEmptyState {isAdmin} {teamSlug} />
    {:else if scope && streams.length > 0 && teamId !== null}
      <AppStreamStrip
        {streams}
        {teamId}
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
        excludedStreamIds={scope.excludedStreamIds}
      />
    {:else}
      <div role="status" aria-busy="true" aria-label={m.circles_apps_label()}>
        {#each [0, 1, 2] as index (index)}
          <AppConversationPreviewSkeleton />
        {/each}
      </div>
    {/if}
  </div>
{/if}
