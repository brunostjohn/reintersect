<script lang="ts">
  import type { ConnectPeerIdentity } from "@reintersect/connect-svelte/connectIdentity";
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import ConnectPeerLogo from "@reintersect/connect-svelte/components/ConnectPeerLogo";
  import { m } from "@reintersect/copy/messages";
  import { appStreamsPath, conversationPath } from "@reintersect/effect/schema";
  import {
    conversationTitleContent,
    MaybeStaticContent,
    READ_ONLY_TITLE_CONFIG,
  } from "@reintersect/tiptap-svelte";
  import { Breadcrumb } from "@reintersect/ui";
  import CircleHoverCardHost from "$lib/components/circleAbout/CircleHoverCardHost.svelte";
  import { CircleHover } from "$lib/components/circleAbout/circleHover.svelte";
  import { useAppConversationPrefetchIntent } from "$lib/prefetches/useAppConversationPrefetch.svelte";
  import { useCircleEntryPrefetch } from "$lib/prefetches/useCircleEntryPrefetch.svelte";
  import { useCircleFeedPrefetch } from "$lib/prefetches/useCircleFeedPrefetch.svelte";
  import { INTENT_PREFETCH_TTL, usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
    teamSlug: string;
    counterpart?: ConnectPeerIdentity;
    ref?: HTMLDivElement;
  }

  let { post, teamSlug, counterpart, ref = $bindable() }: Props = $props();

  const circleIntent = usePrefetchIntent();
  const circleHover = new CircleHover();
  const appsIntent = useAppConversationPrefetchIntent(() =>
    post.appStreamId ? { teamId: post.teamId, streamId: post.appStreamId } : undefined,
  );
  useCircleEntryPrefetch(() => ({
    ttl: INTENT_PREFETCH_TTL,
    target: circleIntent.active ? { circleSlug: teamSlug, teamId: post.teamId } : undefined,
  }));
  useCircleFeedPrefetch({
    ttl: INTENT_PREFETCH_TTL,
    getTarget: () =>
      circleIntent.active ? { circleSlug: teamSlug, teamId: post.teamId } : undefined,
  });

  const titleContent = $derived(conversationTitleContent(post, m.common_labels_untitled_post()));
</script>

<div
  class="mx-auto flex max-w-screen-xl p-4 pb-0 sm:p-6 sm:pb-1 lg:p-8 lg:pb-2 lg:pt-2"
  bind:this={ref}
>
  <div class="relative w-full min-w-0">
    <Breadcrumb.Root class="mx-auto max-w-screen-xl overflow-hidden">
      <Breadcrumb.List class="flex-nowrap overflow-hidden lg:min-h-10 lg:items-center">
        <Breadcrumb.Item class="shrink-0">
          <Breadcrumb.Link
            href={`/circles/${teamSlug}`}
            {@attach circleIntent.attach}
            {@attach circleHover.attach}
          >
            {#if counterpart}
              <span class="flex items-center gap-1.5">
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
                {counterpart.displayName}
              </span>
            {:else}
              <p>{post.team?.emoji} {post.team?.name}</p>
            {/if}
          </Breadcrumb.Link>
        </Breadcrumb.Item>
        <Breadcrumb.Separator class="shrink-0" />
        {#if post.appStreamId}
          <Breadcrumb.Item class="shrink-0">
            <Breadcrumb.Link
              href={appStreamsPath({ teamSlug, streamId: post.appStreamId })}
              {@attach appsIntent.attach}
            >
              {m.circles_apps_label()}
            </Breadcrumb.Link>
          </Breadcrumb.Item>
          <Breadcrumb.Separator class="shrink-0" />
        {/if}
        <Breadcrumb.Item class="min-w-0 flex-1">
          <Breadcrumb.Link
            href={conversationPath({ postId: post.id, teamSlug })}
            class="block min-w-0 overflow-hidden"
          >
            <MaybeStaticContent
              content={titleContent}
              memoKey={`${post.id}:title:${post.updatedAt}:${post.aiGeneratedTitle ?? ""}`}
              type="title"
              config={READ_ONLY_TITLE_CONFIG}
              class="breadcrumb-title-content min-w-0 overflow-hidden"
            />
          </Breadcrumb.Link>
        </Breadcrumb.Item>
      </Breadcrumb.List>
    </Breadcrumb.Root>
    <CircleHoverCardHost slug={teamSlug} {circleHover} />
  </div>
</div>

<style>
  :global(.breadcrumb-title-content .tiptapEditor),
  :global(.breadcrumb-title-content .tiptapEditor p) {
    min-width: 0;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    text-wrap: nowrap;
    white-space: nowrap;
  }
</style>
