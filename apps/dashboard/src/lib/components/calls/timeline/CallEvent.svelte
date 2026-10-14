<script lang="ts">
  import type { ConversationEvent } from "$lib/components/teams/postView/types";
  import { m } from "@reintersect/copy/messages";
  import { decodeUlidTime } from "@reintersect/database/ulid";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { useTimestamp } from "@reintersect/ui";
  import { callFacts } from "$lib/components/calls/block/callPeople";
  import { mirrorFacts } from "$lib/components/calls/callMirror";
  import { callPath } from "$lib/components/calls/callPaths";
  import PersonReference from "$lib/components/teams/postView/PersonReference.svelte";
  import { useZero } from "$lib/components/zero";
  import { actorIdentity } from "$lib/identity/actorIdentity";

  interface Props {
    event: ConversationEvent;
    teamSlug: string;
    live?: boolean;
    formatTime?: (at: Date) => string;
  }

  const { event, teamSlug, live = false, formatTime }: Props = $props();

  const z = useZero();

  const call = $derived(event.call ?? null);
  const mirror = $derived(event.callMirror ?? null);
  const facts = $derived.by(() => {
    if (call !== null) return callFacts(call);

    return mirror === null ? null : mirrorFacts(mirror);
  });
  const summaryCallId = $derived.by(() => {
    if (call?.processingStatus === "ready") return call.id;

    return mirror?.processingStatus === "ready" && mirror.summary !== null ? mirror.id : null;
  });
  const summaryHref = $derived(
    summaryCallId === null
      ? undefined
      : `${callPath({ teamSlug, postId: event.rootPostId, callId: summaryCallId })}/summary?source=timeline`,
  );
  const actor = $derived(
    event.actor ? actorIdentity(event.actor, { fallbackId: event.actor.id }) : null,
  );
  const memberActor = $derived(actor?.kind === "member" ? actor : null);
  const actorMemberId = $derived(event.actorMemberId ?? memberActor?.avatarId ?? null);
  const actorUser = $derived(event.actorMember?.user ?? memberActor?.user ?? null);
  const actorName = $derived.by(() => {
    if (actorMemberId !== null && actorMemberId === z.context?.memberId)
      return m.common_labels_you();
    if (actorUser)
      return actorUser.firstName ?? userDisplayName(actorUser, m.calls_recap_event_former_member());
    if (actor?.kind !== "external") return m.calls_recap_event_former_member();

    return actor.workspaceName
      ? m.connect_calls_person_workspace({ name: actor.name, workspace: actor.workspaceName })
      : actor.name;
  });
  const eventDate = $derived(new Date(decodeUlidTime(event.id)));
  const compactTime = useTimestamp(() => ({ time: eventDate, live, format: "compact" }));
  const dateTime = useTimestamp(() => ({ time: eventDate, live: false, format: "date" }));
  const eventTimeLabel = $derived.by(() => {
    if (formatTime) return formatTime(eventDate);

    const compact = compactTime.time;

    if (compact === undefined) return "";
    if (compact === "now") return m.common_time_just_now();
    if (compact.endsWith("y")) return dateTime.time ?? "";

    return m.calls_recap_event_time_ago({ time: compact });
  });
  const movedTo = $derived(
    event.callScheduledFor === null
      ? undefined
      : new Intl.DateTimeFormat(undefined, {
          weekday: "short",
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        }).format(event.callScheduledFor),
  );

  const TRIGGER_CLASS =
    "relative inline-flex shrink-0 border-0 bg-transparent p-0 text-inherit transition-colors hover:text-foreground focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2";
</script>

{#snippet actorReference()}
  {#if actorMemberId !== null}
    <PersonReference
      memberId={actorMemberId}
      name={actorName}
      user={actorUser}
      class="min-w-0 [&>span:last-child]:-my-1 [&>span:last-child]:truncate [&>span:last-child]:py-1"
    />
  {:else}
    <span class="-my-1 min-w-0 truncate py-1">{actorName}</span>
  {/if}
{/snippet}

<p class="flex min-w-0 items-center gap-1">
  {#if event.kind === "callStarted"}
    {@render actorReference()}
    <span class="shrink-0">{m.calls_recap_event_started_call()}</span>
  {:else if event.kind === "callMoved"}
    {@render actorReference()}
    {#if movedTo}
      <span class="min-w-0 truncate tabular-nums">
        {m.calls_recap_event_moved_call({ time: movedTo })}
      </span>
    {/if}
  {:else}
    {#if summaryHref}
      <a href={summaryHref} class={TRIGGER_CLASS}>{m.calls_recap_event_call_ended()}</a>
    {:else}
      <span class="shrink-0">{m.calls_recap_event_call_ended()}</span>
    {/if}
    {#if facts}
      <span class="-my-1 min-w-0 truncate py-1 tabular-nums">· {facts}</span>
    {/if}
  {/if}
</p>
<span
  class="shrink-0 whitespace-nowrap tabular-nums"
  title={eventDate.toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" })}
  >· {eventTimeLabel}</span
>
