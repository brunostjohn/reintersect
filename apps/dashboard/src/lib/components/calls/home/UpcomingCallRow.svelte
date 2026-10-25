<script lang="ts">
  import type { UpcomingEntry } from "./types";
  import ExternalAuthorSubtitle from "@reintersect/connect-svelte/components/ExternalAuthorSubtitle";
  import { m } from "@reintersect/copy/messages";
  import { conversationPath, personPath } from "@reintersect/effect/schema";
  import { Button, cn } from "@reintersect/ui";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { participantName } from "$lib/components/calls/block/callPeople";
  import { isInJoinWindow } from "$lib/components/calls/callCardState";
  import {
    formatDurationMinutes,
    formatScheduledFor,
    formatStartsIn,
  } from "$lib/components/calls/callFormat";
  import { callSubtitle, callTitle, plainPostTitle } from "$lib/components/calls/callRecord";
  import { testIdProps } from "$lib/utils";
  import { pairPartnerId } from "./upcomingCalls";

  const HOVER_UNLESS_CONTROL =
    "[@media(hover:hover){&:hover:not(:has([data-card-control]:hover))}]:bg-muted/40";

  interface Props {
    entry: UpcomingEntry;
    nowMs: number;
    onJoin: () => void;
  }

  const { entry, nowMs, onJoin }: Props = $props();

  const auth = useAuthContext();

  const call = $derived(entry.call);
  const host = $derived(entry.kind === "mirror" ? entry.call.originWorkspaceName : null);
  const live = $derived(call.status === "live");
  const partner = $derived.by(() => {
    if (entry.kind !== "pair") return null;

    const memberId = pairPartnerId(entry.call, auth.memberId);
    const participant = entry.call.participants.find((person) => person.memberId === memberId);

    return { memberId, name: participant === undefined ? null : participantName(participant) };
  });
  const conversationTitle = $derived.by(() => {
    if (partner === null) return plainPostTitle(call.post?.title, call.post?.aiGeneratedTitle);

    return partner.name === null
      ? m.circle_chat_stream_call_untitled({ noun: "call" })
      : m.calls_dm_title({ name: partner.name });
  });
  const title = $derived(callTitle(call, conversationTitle));
  const subtitle = $derived(callSubtitle(call, conversationTitle));
  const href = $derived(
    entry.kind === "pair"
      ? personPath({ personId: pairPartnerId(entry.call, auth.memberId) })
      : `${conversationPath({ postId: entry.call.postId, teamSlug: entry.call.team?.slug ?? "" })}?call=${entry.call.id}`,
  );
  const joinable = $derived(live || isInJoinWindow(call.scheduledFor, nowMs));
  const whenLabel = $derived.by(() => {
    if (live) return m.calls_recap_upcoming_live_now({ count: call.presentCount });
    if (call.scheduledFor === null) return "";
    if (joinable) return formatStartsIn(call.scheduledFor, nowMs);

    return `${formatScheduledFor({ scheduledFor: call.scheduledFor, nowMs })} · ${formatDurationMinutes(call.durationMinutes ?? 30)}`;
  });
</script>

<li
  class={cn("relative flex items-center gap-3 px-3 py-2 transition-colors", HOVER_UNLESS_CONTROL)}
  data-call-state={call.status}
  data-call-kind={entry.kind}
  {...testIdProps("upcomingCall")}
>
  <div class="flex min-w-0 flex-1 flex-col">
    <p class="flex min-w-0 items-start gap-1.5">
      <a
        {href}
        class="line-clamp-2 min-w-0 break-words rounded-[11px] text-[13px] font-medium leading-5 after:absolute after:inset-0 after:rounded-[inherit] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
      >
        {title}
      </a>
      {#if host}
        <ExternalAuthorSubtitle
          workspaceName={host}
          peerKind="reintersect"
          class="mt-0.5 max-w-[45%] shrink-0"
        />
      {/if}
    </p>

    <p class="flex min-w-0 flex-wrap gap-x-1 text-xs leading-4 text-muted-foreground">
      <span class={cn("tabular-nums", live && "text-foreground")}>
        {#if live}
          <span
            class="inline-block size-1.5 rounded-full bg-brand-600 align-middle dark:bg-brand-300"
            aria-hidden="true"
          ></span>
        {/if}
        {whenLabel}
      </span>
      {#if call.team || subtitle}
        <span class="min-w-20 flex-1 truncate">
          {#if call.team}
            <span aria-hidden="true">·</span>
            <span><span aria-hidden="true">{call.team.emoji}</span> {call.team.name}</span>
          {/if}
          {#if subtitle}
            <span aria-hidden="true">·</span>
            <span>{subtitle}</span>
          {/if}
        </span>
      {/if}
    </p>
  </div>

  {#if joinable}
    <Button
      variant="outline"
      size="sm"
      class="relative z-10 h-7 shrink-0 px-3 text-[13px] max-md:h-8"
      data-card-control
      onclick={onJoin}
    >
      {m.calls_recap_join()}
    </Button>
  {/if}
</li>
