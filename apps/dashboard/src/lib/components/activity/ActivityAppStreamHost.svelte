<script lang="ts">
  import type { ActivityEntry, HeaderSlots } from "./types";
  import Blocks from "@lucide/svelte/icons/blocks";
  import { m } from "@reintersect/copy/messages";
  import { appStreamsPath } from "@reintersect/effect/schema";
  import { conversationTitleLabel } from "@reintersect/tiptap-svelte";
  import { Button } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Array, Option, pipe } from "effect";
  import { appLogEvent } from "$lib/components/circleChat/apps/appLogRows";
  import { useZeroQuery } from "$lib/components/zero";
  import ActivityCtaFact from "./ActivityCtaFact.svelte";
  import ActivityCtaHost from "./ActivityCtaHost.svelte";
  import ActivitySource from "./ActivitySource.svelte";
  import ActivitySourceMessages from "./ActivitySourceMessages.svelte";
  import ActivityTime from "./ActivityTime.svelte";
  import { ACTIVITY_CTA_SECONDARY } from "./activityCta";
  import { appStreamEventsQuery, appStreamLatestQuery } from "./activityPaneQueries";
  import { untitledLabel } from "./activityReasons";
  import { sourceMessageOfAppEvent } from "./activitySource";

  interface Props {
    entry: ActivityEntry;
    slots: HeaderSlots;
  }

  const { entry, slots }: Props = $props();

  const teamId = $derived(entry.circle?.id ?? "");
  const streamsQuery = useZeroQuery(() =>
    teamId === "" ? undefined : queries.appStreams.forCircle({ teamId }),
  );
  const conversationsQuery = useZeroQuery(() =>
    teamId === "" ? undefined : appStreamLatestQuery(teamId, entry.subjectId),
  );
  const eventsQuery = useZeroQuery(() =>
    teamId === "" ? undefined : appStreamEventsQuery(teamId, entry.subjectId),
  );

  const rows = $derived(Array.reverse(eventsQuery.current ?? []));
  const events = $derived(
    Option.match(Option.fromNullable(entry.circle), {
      onNone: () => [],
      onSome: ({ slug }) =>
        Array.filterMap(rows, (row) => Option.fromNullable(appLogEvent(row, slug))),
    }),
  );
  const highlightId = $derived(
    pipe(
      Option.fromNullable(entry.streamKey),
      Option.flatMap((key) =>
        Array.findFirst(rows, ({ id, commentId }) => id === key || commentId === key),
      ),
      Option.map(({ id }) => id),
      Option.getOrNull,
    ),
  );
  const newest = $derived(Option.getOrUndefined(Array.last(events)));
  const shownThreads = $derived(new Set(Array.map(events, ({ thread }) => thread.id)));
  const stream = $derived(streamsQuery.current?.find(({ id }) => id === entry.subjectId));
  const latest = $derived(
    (conversationsQuery.current ?? []).filter(({ id }) => !shownThreads.has(id)),
  );
  const eventState = $derived.by(() => {
    if (events.length > 0) return "ready";

    return eventsQuery.complete || eventsQuery.error !== undefined ? "unavailable" : "loading";
  });
  const status = $derived.by(() => {
    if (stream) return "ready";
    if (streamsQuery.error !== undefined) return "failed";

    return teamId === "" || streamsQuery.complete ? "missing" : "loading";
  });
  const streamHref = $derived(
    entry.circle === null
      ? null
      : appStreamsPath({ teamSlug: entry.circle.slug, streamId: entry.subjectId }),
  );
</script>

<ActivityCtaHost
  kind="appStream"
  title={stream?.name ?? entry.title ?? untitledLabel(entry.subjectKind)}
  {slots}
  {status}
  missing={m.activity_app_stream_missing()}
  handled={stream?.revokedAt ? m.activity_app_stream_revoked() : null}
  onretry={streamsQuery.refetch}
>
  {#snippet lead()}
    <Blocks />
  {/snippet}

  {#snippet facts()}
    {#if entry.circle}
      <ActivityCtaFact>
        {#snippet lead()}
          <span aria-hidden="true">{entry.circle?.emoji}</span>
        {/snippet}
        {entry.circle.name}
      </ActivityCtaFact>
    {/if}
  {/snippet}

  {#snippet actions()}
    {#if streamHref && stream}
      <Button
        variant="outline"
        size="sm"
        class={ACTIVITY_CTA_SECONDARY}
        href={streamHref}
        data-cta-app-open=""
      >
        {m.activity_app_stream_open({ app: stream.name })}
      </Button>
    {/if}
  {/snippet}

  {#snippet source()}
    <ActivitySource
      label={m.activity_source_app_events({ count: Math.max(events.length, 1) })}
      state={eventState}
      note={eventsQuery.error === undefined
        ? m.activity_app_stream_no_events()
        : m.activity_source_failed()}
      onretry={eventsQuery.error === undefined ? undefined : eventsQuery.refetch}
    >
      <ActivitySourceMessages messages={Array.map(events, sourceMessageOfAppEvent)} {highlightId} />
      {#if newest}
        <p class="text-[13px] leading-5 text-muted-foreground" data-cta-app-thread="">
          {m.activity_app_stream_posted_in({ title: newest.thread.title })}
        </p>
      {/if}
    </ActivitySource>
    {#if latest.length > 0}
      <ActivitySource label={m.activity_app_stream_latest()} state="ready">
        <ul class="flex flex-col" data-cta-app-latest="">
          {#each latest as conversation (conversation.id)}
            <li class="flex min-w-0 items-center gap-2 py-1.5 text-sm leading-5">
              <Blocks class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span class="min-w-0 flex-1 truncate text-foreground">
                {conversationTitleLabel(conversation, m.activity_untitled())}
              </span>
              {#if conversation.lastAppActivityAt}
                <ActivityTime
                  at={conversation.lastAppActivityAt}
                  format="list"
                  class="shrink-0 text-xs text-muted-foreground"
                />
              {/if}
            </li>
          {/each}
        </ul>
      </ActivitySource>
    {/if}
  {/snippet}
</ActivityCtaHost>
