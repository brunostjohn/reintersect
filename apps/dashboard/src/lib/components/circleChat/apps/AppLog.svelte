<script lang="ts">
  import type { AppStreamLogRow } from "@reintersect/zero";
  import type { ZeroVirtualListController } from "$lib/components/zero";
  import type { AppLogFilters } from "./appLogFilters";
  import type { AppLogCardRead } from "./types";
  import RotateCw from "@lucide/svelte/icons/rotate-cw";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { appStreamActivity } from "@reintersect/zero/helpers";
  import { Array } from "effect";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { analytics } from "$lib/analytics";
  import { CHAT_SCROLLER_CLASS } from "$lib/components/circleChat/chat/chatScroller.svelte";
  import { CardReads } from "$lib/components/circleChat/chat/streamCards.svelte";
  import { useStreamCardsPrefetch } from "$lib/components/circleChat/chat/useStreamCardsPrefetch.svelte";
  import AppStreamsEmptyState from "$lib/components/teams/apps/AppStreamsEmptyState.svelte";
  import { isRevoked, isSubscribed } from "$lib/components/teams/apps/appConversation";
  import { streamWatermark } from "$lib/components/teams/apps/unseen";
  import { useAppStreamUnseen } from "$lib/components/teams/apps/useAppStreamUnseen.svelte";
  import { useAppStreamVisit } from "$lib/components/teams/apps/useAppStreamVisit.svelte";
  import CreateAppStreamDialog from "$lib/components/ui/settings/parts/circle/apps/CreateAppStreamDialog.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useCircle, useCirclePermissions } from "$lib/hooks";
  import { useAppStartup, useAppStartupReady } from "$lib/stores/appStartup.svelte";
  import AppLogCardReader from "./AppLogCardReader.svelte";
  import AppLogList from "./AppLogList.svelte";
  import AppLogSkeleton from "./AppLogSkeleton.svelte";
  import AppLogToolbar from "./AppLogToolbar.svelte";
  import AppLogToolbarSkeleton from "./AppLogToolbarSkeleton.svelte";
  import {
    appLogFiltersFrom,
    appLogFiltersUrl,
    appLogQueryArgs,
    isAppLogFiltered,
    NO_APP_LOG_FILTERS,
  } from "./appLogFilters";
  import { LOG_COLUMN_CLASS } from "./appLogGrid";
  import { AppLogRelease, movedThreadIds } from "./appLogRelease.svelte";
  import { firstPageLanded, newestCreatedAt } from "./appLogRows";
  import { provideAppStreamSubscriptions } from "./appStreamSubscriptions.svelte";

  interface Props {
    teamSlug: string;
    now?: number;
  }

  interface Watermarks {
    readonly teamId: string;
    readonly after: ReadonlyMap<string, number>;
  }

  const { teamSlug, now }: Props = $props();

  const startup = useAppStartup();
  const permissions = useCirclePermissions(() => ({ slug: teamSlug }));
  const circleState = useCircle(() => teamSlug);

  let controller = $state.raw<ZeroVirtualListController<AppStreamLogRow>>();
  let watermarks = $state.raw<Watermarks | null>(null);
  let revealedFor = $state<string | null>(null);
  let adding = $state(false);

  const cardReads = new CardReads<AppLogCardRead>();

  const teamId = $derived(circleState.circle?.id ?? null);
  const circleName = $derived(circleState.circle?.name ?? null);
  const isAdmin = $derived(permissions.hasRole(["owner", "admin"]));
  const myMembershipCreatedAt = $derived(permissions.member?.createdAt ?? null);

  const streamsQuery = useZeroQuery(() =>
    teamId ? queries.appStreams.forCircle({ teamId }) : undefined,
  );
  useStreamCardsPrefetch(() => ({ teamId: teamId ?? undefined, ttl: "1m" }));

  const streams = $derived(streamsQuery.current ?? []);
  const settled = $derived(streamsQuery.complete && !streamsQuery.stale);
  const emptyCircle = $derived(
    streamsQuery.notFound && (permissions.query.complete || permissions.query.error !== undefined),
  );
  const covered = $derived(teamId === null || revealedFor !== teamId);

  const filters = $derived(appLogFiltersFrom(page.url.searchParams));
  const queryArgs = $derived(
    appLogQueryArgs({ filters, streamIds: Array.map(streams, ({ id }) => id) }),
  );
  const filtered = $derived(isAppLogFiltered(queryArgs));
  const filterKey = $derived(`${queryArgs.streamIds?.join(",") ?? ""}|${queryArgs.search ?? ""}`);
  const onlyStreamId = $derived(
    queryArgs.streamIds?.length === 1 ? (queryArgs.streamIds[0] ?? null) : null,
  );
  const onlyStreamName = $derived(
    queryArgs.search === undefined
      ? (streams.find(({ id }) => id === onlyStreamId)?.name ?? null)
      : null,
  );
  const loadedRows = $derived(controller?.loadedRows ?? []);
  const movedThreads = $derived(movedThreadIds(loadedRows));
  const release = new AppLogRelease(() => ({
    rows: loadedRows,
    settled: (postId) => cardReads.get(postId)?.settled === true,
  }));
  const newestEventAt = $derived(
    Math.max(0, ...Array.map(streams, (stream) => appStreamActivity(stream).lastEventAt ?? 0)),
  );

  provideAppStreamSubscriptions(() => streams);

  const unseen = useAppStreamUnseen(() => ({
    teamId,
    streams,
    myMembershipCreatedAt,
    selectedStreamId: onlyStreamId,
  }));
  const visit = useAppStreamVisit(() => ({
    teamId,
    streams: queryArgs.streamIds ?? null,
    unseen: streamsQuery.complete && unseen.complete ? unseen.counts : undefined,
    throughActivityAt:
      queryArgs.search === undefined ? newestCreatedAt(controller?.loadedRows ?? []) : null,
  }));

  useAppStartupReady(() => {
    const query = circleState.thisCircleQuery;

    if (query.error || query.notFound) return true;
    if (!query.complete || query.stale) return false;
    if (streamsQuery.error) return true;
    if (streamsQuery.notFound) return emptyCircle;

    return !covered;
  }, "circleChat.appLog");

  $effect(() => {
    if (!settled || teamId === null || streams.length === 0) return;
    if (!firstPageLanded(controller) || release.held.size > 0) return;

    revealedFor = teamId;
  });

  $effect.pre(() => {
    if (teamId === null || myMembershipCreatedAt === null || !settled) return;
    if (watermarks?.teamId === teamId) return;

    watermarks = {
      teamId,
      after: new Map(
        streams.map((stream) => [
          stream.id,
          streamWatermark({ stream, subscription: stream.subscriptions, myMembershipCreatedAt }),
        ]),
      ),
    };
  });

  const retryStreams = () => {
    const { details } = streamsQuery;

    if (details?.type === "error") details.retry();
  };

  const applyFilters = (next: AppLogFilters) => {
    void goto(appLogFiltersUrl(page.url, next), {
      keepFocus: true,
      noScroll: true,
      replaceState: true,
    });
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

<section
  class="relative flex h-full min-h-0 flex-col"
  aria-label={m.circles_apps_label()}
  data-app-log=""
>
  {#if streamsQuery.error}
    <div
      class="flex flex-col items-center gap-2 px-4 py-10 text-center text-[13px] text-muted-foreground"
      role="alert"
      data-app-log-streams-error=""
    >
      <p>{m.circles_apps_load_failed()}</p>
      <Button
        variant="outline"
        size="sm"
        class="mt-2 h-8 gap-1.5 text-[13px]"
        onclick={retryStreams}
        data-app-log-retry=""
      >
        <RotateCw />
        {m.common_actions_try_again()}
      </Button>
    </div>
  {:else if emptyCircle}
    <div class="mx-auto w-full max-w-3xl px-3 pt-6">
      <AppStreamsEmptyState {isAdmin} {teamSlug} onadd={() => (adding = true)} />
    </div>
  {:else}
    {#if settled && teamId !== null && streams.length > 0}
      {#each movedThreads as postId (postId)}
        <AppLogCardReader reads={cardReads} {teamId} {postId} />
      {/each}

      <div
        class={cn("flex min-h-0 flex-1 flex-col", covered && "invisible")}
        inert={covered}
        data-app-log-screen=""
      >
        <AppLogToolbar
          {filters}
          {streams}
          canAdd={isAdmin}
          countFor={visit.countFor}
          onchange={applyFilters}
          onadd={() => (adding = true)}
        />

        <div class="relative min-h-0 flex-1">
          {#key filterKey}
            <AppLogList
              bind:controller
              {teamId}
              {teamSlug}
              streamIds={queryArgs.streamIds}
              search={queryArgs.search}
              {filtered}
              streamName={onlyStreamName}
              watermarks={watermarks?.teamId === teamId ? watermarks.after : null}
              arrivalsAfter={newestEventAt}
              hiddenRowKeys={release.held}
              {now}
              skeleton={!covered}
              onclearfilters={() => applyFilters(NO_APP_LOG_FILTERS)}
            />
          {/key}
        </div>
      </div>
    {/if}

    {#if covered}
      <div
        class="absolute inset-0 flex flex-col"
        role="status"
        aria-busy="true"
        aria-label={m.circles_apps_label()}
        data-app-log-loading=""
      >
        <AppLogToolbarSkeleton canAdd={isAdmin} />

        <div class="relative min-h-0 flex-1 overflow-hidden">
          <div class={cn(CHAT_SCROLLER_CLASS, "bottom-0 overflow-y-hidden")}>
            <div class={LOG_COLUMN_CLASS}>
              <AppLogSkeleton />
            </div>
          </div>
        </div>
      </div>
    {/if}
  {/if}
</section>

{#if isAdmin && circleName !== null}
  <CreateAppStreamDialog
    open={adding}
    slug={teamSlug}
    {circleName}
    onOpenChange={(open) => (adding = open)}
  />
{/if}
