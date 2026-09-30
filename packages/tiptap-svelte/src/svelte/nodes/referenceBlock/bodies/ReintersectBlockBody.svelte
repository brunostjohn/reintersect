<script lang="ts">
  import type { ReferenceBlockBodyProps } from "#svelte/nodes/externalReference/providers/types.ts";
  import MessageSquare from "@lucide/svelte/icons/message-square";
  import { m } from "@reintersect/copy/messages";
  import { actorDisplayName, userDisplayName } from "@reintersect/effect/clientUtils";
  import { BlobatarAvatar, FacehashAvatar, Skeleton, useTimestamp } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "@reintersect/zero-svelte";
  import { Array, Option, pipe } from "effect";
  import {
    callAnchorOfLink,
    callReferenceHeadline,
    callReferenceWhen,
  } from "#svelte/nodes/externalReference/callReference.ts";
  import { useCallReferenceAnchor } from "#svelte/nodes/externalReference/useCallReferenceAnchor.svelte.ts";
  import { useReintersectReference } from "#svelte/nodes/externalReference/useReintersectReference.svelte.ts";
  import { REFERENCE_PILL_CLASS } from "#svelte/nodes/externalReference/visual.ts";
  import { actorImageUrl } from "#svelte/nodes/mention/actorImage.ts";
  import { useOptionalMentionAdapter } from "#svelte/nodes/mention/searchContext.ts";

  const { details }: ReferenceBlockBodyProps = $props();

  const OWNER_LIMIT = 3;
  const LINE_CLASS = "text-[13px] leading-[1.4] text-muted-foreground";
  const META_CLASS = `flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 ${LINE_CLASS}`;

  const mentions = useOptionalMentionAdapter();
  const reintersect = $derived(details.provider === "reintersect" ? details : undefined);
  const reference = useReintersectReference(() => reintersect);
  const post = $derived(reference.post);
  const decision = $derived(reference.decision);
  const conversation = $derived(reference.conversation);
  const call = $derived(reference.call);
  const callWhen = $derived(call ? callReferenceWhen(call) : undefined);
  const callHeadline = $derived(call ? callReferenceHeadline(call) : undefined);
  const anchorLine = useCallReferenceAnchor(() => ({
    call,
    anchor: callAnchorOfLink(reintersect?.url),
  }));

  const currentDecisionId = $derived(post?.currentDecisionId ?? undefined);
  const settledQuery = useZeroQuery(() =>
    post && currentDecisionId
      ? queries.decisions.byId({ decisionId: currentDecisionId, postId: post.id })
      : undefined,
  );
  const settled = $derived(settledQuery.current?.titleText.trim() || undefined);

  const authorName = $derived(actorDisplayName(post?.author, "") || undefined);
  const authorImageUrl = $derived(
    post && mentions
      ? actorImageUrl(post.author, {
          imageResolver: mentions.imageResolver,
          toolkitLogoResolver: mentions.toolkitLogoResolver,
        })
      : undefined,
  );
  const replies = $derived(
    post ? `${post.commentCount} ${post.commentCount === 1 ? "reply" : "replies"}` : "",
  );

  const decisionCurrent = $derived(decision?.post?.currentDecisionId === decision?.id);
  const owners = $derived(
    pipe(
      decision?.participants ?? [],
      Array.filter(({ role }) => role === "action_owner"),
      Array.filterMap(({ member }) =>
        Option.map(Option.fromNullable(member), (known) => ({
          id: known.id,
          name: userDisplayName(known.user, "Someone"),
          imageUrl: mentions?.imageResolver(known.user?.image),
        })),
      ),
    ),
  );
  const shownOwners = $derived(owners.slice(0, OWNER_LIMIT));

  const summary = $derived(
    reintersect?.kind === "agent" && reintersect.access === "full"
      ? reintersect.summary?.trim() || undefined
      : undefined,
  );
  const lastActivity = useTimestamp(() => ({
    time: new Date(conversation?.lastMessageAt ?? 0),
    live: false,
  }));
</script>

<div class="min-w-0" data-reintersect-body={reference.status}>
  {#if reference.status === "private"}
    <p class={LINE_CLASS}>{m.editor_references_reintersect_private({ noun: reference.noun })}</p>
  {:else if reference.status === "error"}
    <p class={LINE_CLASS}>
      {m.editor_references_reintersect_load_failed({ noun: reference.noun })}
    </p>
  {:else if post}
    <div class="flex min-w-0 flex-col gap-2">
      <p class={META_CLASS}>
        {#if post.team}
          <span class="inline-flex min-w-0 items-center gap-1.5">
            <span class="select-none text-[12px] leading-none" aria-hidden="true"
              >{post.team.emoji ?? "#"}</span
            >
            <span class="max-w-[20ch] truncate text-foreground/85">{post.team.name}</span>
          </span>
        {/if}
        <span class="inline-flex min-w-0 items-center gap-1.5">
          <FacehashAvatar
            id={post.authorId}
            name={authorName ?? ""}
            loading={authorName === undefined}
            imageUrl={authorImageUrl}
            class="size-5 shrink-0 rounded-full text-[9px]"
          />
          {#if authorName}
            <span class="max-w-[20ch] truncate">{authorName}</span>
          {:else}
            <Skeleton tag="span" class="inline-block h-3 w-24" aria-hidden="true" />
          {/if}
        </span>
        <span class="inline-flex shrink-0 items-center gap-1.5 tabular-nums">
          <MessageSquare class="size-3.5 shrink-0" aria-hidden="true" />
          {replies}
        </span>
      </p>
      {#if settled}
        <p class="flex min-w-0 items-center gap-2 text-[13px] leading-[1.4] text-foreground/85">
          <span class={REFERENCE_PILL_CLASS}>{m.common_labels_decided()}</span>
          <span class="min-w-0 truncate">{settled}</span>
        </p>
      {/if}
    </div>
  {:else if decision}
    <div class="flex min-w-0 flex-col gap-2">
      {#if decision.titleText.trim()}
        <p class="truncate text-[13px] leading-[1.4] text-foreground/85">{decision.titleText}</p>
      {/if}
      <p class={META_CLASS}>
        <span class={REFERENCE_PILL_CLASS}
          >{decisionCurrent
            ? m.editor_references_decision_current()
            : m.common_labels_superseded()}</span
        >
        {#if shownOwners.length > 0}
          <span class="inline-flex min-w-0 items-center gap-1.5">
            <span class="flex shrink-0 items-center -space-x-1.5">
              {#each shownOwners as owner (owner.id)}
                <FacehashAvatar
                  id={owner.id}
                  name={owner.name}
                  imageUrl={owner.imageUrl}
                  class="size-5 shrink-0 rounded-full text-[9px] ring-2 ring-background"
                />
              {/each}
            </span>
            <span class="min-w-0 truncate">{owners.map(({ name }) => name).join(", ")}</span>
          </span>
        {/if}
      </p>
    </div>
  {:else if conversation}
    <div class="flex min-w-0 items-center gap-2.5">
      <BlobatarAvatar
        id={reference.id}
        animate="hover"
        class="size-6 shrink-0 [&_svg]:!size-full"
      />
      <div class="min-w-0 flex-1">
        {#if summary}
          <p class="truncate text-[13px] leading-[1.4] text-foreground/85">{summary}</p>
        {/if}
        <p class="truncate {LINE_CLASS} tabular-nums">
          {m.editor_references_last_activity({ time: lastActivity.time })}
        </p>
      </div>
    </div>
  {:else if call && callWhen}
    <div class="flex min-w-0 flex-col gap-2">
      {#if callHeadline}
        <p class="truncate text-[13px] leading-[1.4] text-foreground/85">{callHeadline}</p>
      {/if}
      <p class={META_CLASS}>
        {#if callWhen.live}
          <span class={REFERENCE_PILL_CLASS}>{m.editor_references_call_live()}</span>
        {:else}
          {#if callWhen.date}
            <span class="shrink-0 tabular-nums">{callWhen.date}</span>
          {/if}
          {#if callWhen.duration}
            <span class="shrink-0 tabular-nums">{callWhen.duration}</span>
          {/if}
        {/if}
      </p>
      {#if anchorLine.line}
        <p class="{LINE_CLASS} tabular-nums" data-reintersect-call-anchor>{anchorLine.line}</p>
      {/if}
    </div>
  {:else}
    <div class="flex flex-col gap-2" data-reintersect-loading>
      <Skeleton class="h-3.5 w-3/5 rounded" />
      <Skeleton class="h-3.5 w-2/5 rounded" />
    </div>
  {/if}
</div>
