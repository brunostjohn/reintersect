<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { HTMLAttributes } from "svelte/elements";
  import AppChip from "@reintersect/connect-svelte/components/AppChip";
  import ExternalAuthorSubtitle from "@reintersect/connect-svelte/components/ExternalAuthorSubtitle";
  import { cn, Skeleton } from "@reintersect/ui";
  import {
    ActorAvatar,
    hoverCardMemberId,
    MEMBER_NAME_LINK_CLASS,
    MemberHoverCard,
  } from "$lib/components/identity";
  import { actorIdentity } from "$lib/identity/actorIdentity";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
    teamSlug: string;
  }

  const { post, teamSlug, ...props }: Props = $props();

  const author = $derived(actorIdentity(post.author, { fallbackId: post.authorId, teamSlug }));
  const authorMemberId = $derived(hoverCardMemberId(author));
</script>

<div {...props} data-testid="postAuthor" class={cn("flex items-center gap-2", props.class)}>
  <MemberHoverCard memberId={authorMemberId} decorative class="flex size-8 shrink-0 rounded-full">
    <ActorAvatar identity={author} sizes="32px" class="size-8" presence />
  </MemberHoverCard>
  <div class="flex min-w-0 flex-col gap-1">
    <div class="flex min-w-0 flex-wrap items-center gap-1.5">
      <p class="text-sm font-medium leading-none tracking-tighter">
        {#if author.name}
          <MemberHoverCard memberId={authorMemberId} class={MEMBER_NAME_LINK_CLASS}>
            {author.name}
          </MemberHoverCard>
        {:else}
          <Skeleton tag="span" class="inline-block h-[1em] w-24" aria-hidden="true" />
        {/if}
      </p>
      {#if author.kind === "app"}
        <AppChip size="row" />
      {:else if author.kind === "external" && author.workspaceName !== null}
        <ExternalAuthorSubtitle
          workspaceName={author.workspaceName}
          peerKind={author.peerKind}
          size="row"
        />
      {/if}
    </div>
    {#if author.kind !== "external" && author.subtitle}
      <p class="text-xs leading-none tracking-tighter text-muted-foreground">
        {author.subtitle}
      </p>
    {/if}
  </div>
</div>
