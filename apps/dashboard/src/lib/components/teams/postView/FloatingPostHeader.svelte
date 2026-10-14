<script lang="ts">
  import type { ConnectPeerIdentity } from "@reintersect/connect-svelte/connectIdentity";
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import AppChip from "@reintersect/connect-svelte/components/AppChip";
  import ConnectPeerLogo from "@reintersect/connect-svelte/components/ConnectPeerLogo";
  import { m } from "@reintersect/copy/messages";
  import { conversationHasByline } from "@reintersect/effect/clientUtils";
  import { conversationTitleLabel } from "@reintersect/tiptap-svelte";
  import { cn, DropdownContextMenu } from "@reintersect/ui";
  import { prefersReducedMotion } from "svelte/motion";
  import { fly } from "svelte/transition";
  import { IdentityName } from "$lib/components/identity";
  import PostActionsDropdown from "$lib/components/teams/PostActionsDropdown.svelte";
  import PostPreviewDropdownActions from "$lib/components/teams/PostPreviewDropdownActions.svelte";
  import Actions from "$lib/components/teams/postView/Actions.svelte";
  import { POST_FLOATING_SURFACE_CLASS } from "$lib/components/teams/postView/postFloatingSurface";
  import { actorIdentity } from "$lib/identity/actorIdentity";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
    teamSlug: string;
    counterpart?: ConnectPeerIdentity;
    viewerCount: number;
    visible: boolean;
    bounds: {
      left: number;
      top: number;
      width: number;
    };
    onBackToTop: () => void;
    onDelete: () => void;
    onUpdateDecision: () => void;
    onExecute: () => void;
    onResolve: () => void;
    onEdit?: () => void;
    onSharePublicly?: () => void;
    ref?: HTMLDivElement;
  }

  let {
    post,
    teamSlug,
    counterpart,
    viewerCount,
    visible,
    bounds,
    onBackToTop,
    onDelete,
    onUpdateDecision,
    onExecute,
    onResolve,
    onEdit,
    onSharePublicly,
    ref = $bindable(),
  }: Props = $props();

  const REVEAL_DURATION_MS = 200;
  const conversationTitle = $derived(conversationTitleLabel(post, m.common_labels_untitled_post()));
  const author = $derived(actorIdentity(post.author, { fallbackId: post.authorId, teamSlug }));
  const byline = $derived(conversationHasByline(author.kind));
</script>

<div
  bind:this={ref}
  inert={!visible}
  aria-hidden={!visible}
  data-testid="post-floating-header"
  data-desktop-titlebar-controls
  data-lightbox-chrome="up"
  class="pointer-events-none fixed z-40"
  style={`left: ${bounds.left}px; top: ${bounds.top + 12}px; width: ${bounds.width}px; --lightbox-exit: ${bounds.top + 12}px;`}
>
  <div
    class="mx-auto flex w-full max-w-screen-xl items-center justify-between gap-3 px-2 sm:px-6 lg:px-8"
  >
    {#if visible}
      <button
        type="button"
        class={cn(
          POST_FLOATING_SURFACE_CLASS,
          "pointer-events-auto flex min-h-[50px] min-w-0 max-w-[30rem] flex-1 items-center gap-2 px-3.5 py-1.5 text-left hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        )}
        aria-label={m.circles_floating_header_back_to_top({ title: conversationTitle })}
        title={m.circles_floating_header_back_to_top({ title: conversationTitle })}
        onclick={onBackToTop}
        transition:fly={{ y: -8, duration: prefersReducedMotion.current ? 0 : REVEAL_DURATION_MS }}
      >
        {#if counterpart}
          <span class="flex shrink-0" aria-hidden="true">
            <ConnectPeerLogo
              id={counterpart.id}
              organizationId={counterpart.organizationId}
              name={counterpart.displayName}
              avatarUrl={counterpart.avatarUrl}
              class="size-4"
              fallbackClass="text-[7px]"
            />
          </span>
        {:else}
          <span class="shrink-0 text-base leading-none">{post.team?.emoji}</span>
        {/if}
        <span class="min-w-0 flex-1">
          <span class="block truncate text-sm font-semibold leading-tight"
            >{conversationTitle}</span
          >
          <span
            class="mt-0.5 flex min-w-0 items-center gap-1 text-xs leading-tight text-muted-foreground"
          >
            <span class="truncate">
              {counterpart?.displayName ?? post.team?.name ?? m.common_labels_circle()}
            </span>
            {#if byline}
              <span aria-hidden="true">·</span>
              <span class="truncate"><IdentityName name={author.name} /></span>
            {/if}
            {#if author.kind === "app"}
              <AppChip class="shrink-0" />
            {/if}
            {#if viewerCount > 0}
              <span aria-hidden="true">·</span>
              <span class="shrink-0 tabular-nums"
                >{m.circles_here_count({ count: viewerCount })}</span
              >
            {/if}
          </span>
        </span>
      </button>

      <div
        class={cn(
          POST_FLOATING_SURFACE_CLASS,
          "pointer-events-auto flex shrink-0 items-center p-0.5",
        )}
        transition:fly={{ y: -8, duration: prefersReducedMotion.current ? 0 : REVEAL_DURATION_MS }}
      >
        <DropdownContextMenu.Root exclusive>
          <DropdownContextMenu.ContextOnly>
            <Actions {post} variant="floating" {onExecute} {onResolve} />
            <PostActionsDropdown postId={post.id} {teamSlug} variant="floating" />
          </DropdownContextMenu.ContextOnly>
          <PostPreviewDropdownActions
            dropdownAlign="end"
            currentActivityId={post.feedEvent?.activitySortPath ?? null}
            {post}
            {teamSlug}
            {onDelete}
            {onUpdateDecision}
            {onResolve}
            {onEdit}
            {onExecute}
            {onSharePublicly}
          />
        </DropdownContextMenu.Root>
      </div>
    {/if}
  </div>
</div>
