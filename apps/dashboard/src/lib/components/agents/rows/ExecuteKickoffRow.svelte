<script lang="ts">
  import type { ExecuteKickoffModel, ExecuteKickoffRow } from "$lib/components/agents/model";
  import { formatCallTimestamp } from "@reintersect/calls";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { replyPath } from "@reintersect/effect/schema";
  import { MaybeStaticContent } from "@reintersect/tiptap-svelte";
  import { useTimestamp } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { base } from "$app/paths";
  import { authorDisplayName } from "$lib/components/agents/model";
  import PersonReference from "$lib/components/teams/postView/PersonReference.svelte";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { callRecapTranscriptHref } from "$lib/memory/callSource";
  import AgentModelChips from "./AgentModelChips.svelte";

  interface Props {
    kickoff: ExecuteKickoffRow;
    startedWith: ExecuteKickoffModel | null;
  }

  const { kickoff, startedWith }: Props = $props();

  const z = useZero();
  const viewerId = $derived(z.context?.memberId);
  const { requester, source, postId } = $derived(kickoff);

  const postQuery = useZeroQuery(() =>
    source.kind === "conversation" ? undefined : queries.posts.recent({ postIds: [postId] }),
  );
  const replyQuery = useZeroQuery(() =>
    source.kind === "reply" ? queries.replies.byline({ id: source.replyId }) : undefined,
  );
  const teamSlug = $derived(postQuery.current?.[0]?.team?.slug);
  const reply = $derived(replyQuery.current);

  const requesterName = $derived.by(() => {
    if (requester === null) return m.circles_former_member_sentence_start();
    if (requester.memberId === viewerId) return m.common_labels_you();

    return authorDisplayName(requester);
  });

  const replyLabel = $derived.by(() => {
    const author = reply?.author?.member;
    const name = author?.user?.firstName || userDisplayName(author?.user, "");

    if (!author) return m.agents_execute_kickoff_unnamed_reply_link();
    if (author.id === viewerId) return m.agents_execute_kickoff_own_reply_link();
    if (author.id === requester?.memberId) return m.agents_execute_kickoff_their_reply_link();

    return name
      ? m.agents_execute_kickoff_reply_link({ name })
      : m.agents_execute_kickoff_unnamed_reply_link();
  });

  const sourceLabel = $derived(
    source.kind === "call"
      ? m.agents_execute_kickoff_call_link({
          from: formatCallTimestamp(source.fromMs),
          to: formatCallTimestamp(source.toMs),
        })
      : replyLabel,
  );

  const sourceHref = $derived.by(() => {
    if (teamSlug === undefined) return undefined;
    if (source.kind === "call") {
      return callRecapTranscriptHref({
        teamSlug,
        postId,
        callId: source.callId,
        seq: null,
        source: null,
      });
    }
    if (source.kind === "reply") {
      return `${base}${replyPath({
        postId,
        teamSlug,
        replyId: source.replyId,
        parentReplyId: reply?.repliesToId ?? null,
      })}`;
    }

    return undefined;
  });

  const startedAt = $derived(new Date(kickoff.startedAt));
  const compactTime = useTimestamp(() => ({ time: startedAt, live: true, format: "compact" }));
  const dateTime = useTimestamp(() => ({ time: startedAt, live: false, format: "date" }));
  const timeLabel = $derived.by(() => {
    const compact = compactTime.time;

    if (compact === undefined) return "";
    if (compact === "now") return m.common_time_just_now();
    if (compact.endsWith("y")) return dateTime.time ?? "";

    return m.circles_event_time_ago({ time: compact });
  });
</script>

<div data-execute-kickoff="" class="mx-auto w-full max-w-3xl pb-10 md:px-6">
  <div class="rounded-xl border border-border/70 bg-muted/30 px-4 py-3">
    <p class="text-[13px] leading-5 text-muted-foreground">
      {#if requester}
        <PersonReference
          memberId={requester.memberId}
          name={requesterName}
          user={requester}
          class="align-bottom font-medium text-foreground"
        />
      {:else}
        <span class="font-medium text-foreground">{requesterName}</span>
      {/if}
      {#if source.kind === "conversation"}
        {m.agents_execute_kickoff_conversation_suffix()}
      {:else}
        {m.agents_execute_kickoff_source_prefix()}
        {#if sourceHref}
          <a
            href={sourceHref}
            class="rounded-sm text-foreground underline-offset-2 transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            data-execute-kickoff-source={source.kind}
            >{sourceLabel}</a
          >
        {:else}
          <span class="text-foreground" data-execute-kickoff-source={source.kind}
            >{sourceLabel}</span
          >
        {/if}
      {/if}
      <span aria-hidden="true">·</span>
      <time
        datetime={startedAt.toISOString()}
        title={startedAt.toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" })}
        class="whitespace-nowrap tabular-nums"
        >{timeLabel}</time
      >
    </p>
    {#if startedWith}
      <div class="mt-2 flex min-w-0 flex-wrap items-center gap-1 text-muted-foreground">
        <AgentModelChips
          conversationType={startedWith.conversationType}
          modelProvider={startedWith.modelProvider}
          modelId={startedWith.modelId}
          reasoningEffort={startedWith.reasoningEffort}
        />
      </div>
    {/if}
    {#if kickoff.note}
      <MaybeStaticContent
        class="mt-3 text-sm text-foreground"
        type="agentPrompt"
        content={kickoff.note}
        memoKey={kickoff.eventId}
        config={{ compactProse: true }}
      />
    {/if}
  </div>
</div>
