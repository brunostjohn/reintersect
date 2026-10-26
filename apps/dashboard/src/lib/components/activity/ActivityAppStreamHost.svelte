<script module lang="ts">
  const LATEST_CONVERSATIONS = 3;
</script>

<script lang="ts">
  import type { ActivityEntry, HeaderSlots } from "./types";
  import Blocks from "@lucide/svelte/icons/blocks";
  import { m } from "@reintersect/copy/messages";
  import { conversationTitleLabel } from "@reintersect/tiptap-svelte";
  import { Timestamp } from "@reintersect/ui";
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
  const latest = $derived(
    (conversationsQuery.current ?? []).filter(({ id }) => id !== event?.thread.id),
  );
  const eventState = $derived.by(() => {
    if (event) return "ready";
    if (entry.streamKey === null) return "empty";

    return eventQuery.complete ? "unavailable" : "loading";
  });
  const status = $derived.by(() => {
    if (stream) return "ready";
    if (streamsQuery.error !== undefined) return "failed";

    return teamId === "" || streamsQuery.complete ? "missing" : "loading";
  });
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

  {#snippet source()}
    <ActivitySource
      label={m.activity_source_event()}
      state={eventState}
      note={m.activity_source_deleted()}
    >
      {#if event}
        <ActivitySourceMessages
          messages={[sourceMessageOfAppEvent(event)]}
          highlightId={event.key}
        />
        <p class="text-[13px] leading-5 text-muted-foreground" data-cta-app-thread="">
          {m.activity_app_stream_posted_in({ title: event.thread.title })}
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
      </ActivitySource>
    {/if}
  {/snippet}
</ActivityCtaHost>
