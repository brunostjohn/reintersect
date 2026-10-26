<script module lang="ts">
  const LATEST_CONVERSATIONS = 3;
</script>

<script lang="ts">
  import type { ActivityEntry, HeaderSlots } from "./types";
  import Blocks from "@lucide/svelte/icons/blocks";
  import { m } from "@reintersect/copy/messages";
  import { appStreamsPath } from "@reintersect/effect/schema";
  import { conversationTitleLabel } from "@reintersect/tiptap-svelte";
  import { Button, Timestamp } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { appLogEvent } from "$lib/components/circleChat/apps/appLogRows";
  import { useZeroQuery } from "$lib/components/zero";
  import ActivityCtaFact from "./ActivityCtaFact.svelte";
  import ActivityCtaHost from "./ActivityCtaHost.svelte";
  import ActivitySource from "./ActivitySource.svelte";
  import ActivitySourceMessages from "./ActivitySourceMessages.svelte";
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
    teamId === ""
      ? undefined
      : queries.appStreams.conversations({
          teamId,
          appStreamId: entry.subjectId,
          excludedStreamIds: [],
          limit: LATEST_CONVERSATIONS,
          dir: "backward",
          start: null,
        }),
  );

  const eventQuery = useZeroQuery(() =>
    teamId === "" || entry.streamKey === null
      ? undefined
      : queries.appStreams.logEntry({ teamId, key: entry.streamKey }),
  );
  const event = $derived(
    eventQuery.current && entry.circle
      ? appLogEvent(eventQuery.current, entry.circle.slug)
      : undefined,
  );
  const stream = $derived(streamsQuery.current?.find(({ id }) => id === entry.subjectId));
  const latest = $derived(conversationsQuery.current ?? []);
  const eventMissing = $derived(entry.streamKey !== null && eventQuery.complete && !event);
  const eventState = $derived.by(() => {
    if (event || latest.length > 0) return "ready";
    if (entry.streamKey === null) return "empty";

    return eventQuery.complete ? "unavailable" : "loading";
  });
  const status = $derived.by(() => {
    if (stream) return "ready";
    if (streamsQuery.error !== undefined) return "failed";

    return teamId === "" || streamsQuery.complete ? "missing" : "loading";
  });
  const href = $derived(
    entry.circle
      ? appStreamsPath({ teamSlug: entry.circle.slug, streamId: entry.subjectId })
      : null,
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

  {#snippet source()}
    <ActivitySource
      state={eventState}
      note={entry.streamKey === null ? m.activity_app_stream_no_event() : m.activity_source_deleted()}
      {href}
      hrefLabel={m.activity_open_app()}
    >
      {#if eventMissing}
        <p class="text-[13px] leading-5 text-muted-foreground" role="status">
          {m.activity_source_deleted()}
        </p>
      {:else if event}
        <ActivitySourceMessages
          messages={[sourceMessageOfAppEvent(event)]}
          highlightId={event.key}
        />
        <p class="text-[13px] leading-5 text-muted-foreground" data-cta-app-thread="">
          {m.activity_app_stream_posted_in({ title: event.thread.title })}
        </p>
      {/if}
      {#if latest.length > 0}
        <ul
          class="flex flex-col divide-y divide-border/60 rounded-lg border border-border/60"
          data-cta-app-latest=""
        >
          {#each latest as conversation (conversation.id)}
            <li class="flex min-w-0 items-center gap-2 px-3 py-2 text-[13px] leading-5">
              <Blocks class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span class="min-w-0 flex-1 truncate text-foreground/85">
                {conversationTitleLabel(conversation, m.activity_untitled())}
              </span>
              {#if conversation.lastAppActivityAt}
                <Timestamp
                  size="xs"
                  time={conversation.lastAppActivityAt}
                  live={false}
                  variant="timeOfDay"
                  class="shrink-0 tabular-nums text-muted-foreground"
                />
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
    </ActivitySource>
  {/snippet}

  {#snippet actions()}
    {#if href}
      <Button size="sm" class="h-8 px-3 text-[13px]" {href}>{m.activity_open_app()}</Button>
    {/if}
  {/snippet}
</ActivityCtaHost>
