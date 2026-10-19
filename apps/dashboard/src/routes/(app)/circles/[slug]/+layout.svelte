<script lang="ts">
  import type { LayoutProps } from "./$types";
  import { queries } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import {
    CircleShell,
    CircleViewPage,
    circleChatConversationsUrlFromLegacyView,
    circleChatViewForRoute,
    isCircleConversationRoute,
    provideCircleChatSurface,
  } from "$lib/components/circleChat/shell";
  import CircleVisitTracker from "$lib/components/circlesAll/CircleVisitTracker.svelte";
  import { TeamWrapper } from "$lib/components/teams";

  const { data, children }: LayoutProps = $props();

  const surface = provideCircleChatSurface(() => data.slug);
  const onConversation = $derived(isCircleConversationRoute(page.route.id));
  const view = $derived(onConversation ? "chat" : circleChatViewForRoute(page.route.id));
  const conversationId = $derived(onConversation ? page.params.id : undefined);
  const sharedWithLegacy = $derived(view === "chat" || view === "apps");
  const legacy = $derived(view === undefined || (sharedWithLegacy && surface.state === "legacy"));
  const pendingConversationId = $derived(surface.state === "pending" ? conversationId : undefined);
  const legacyViewRedirect = $derived.by(() => {
    if (view === undefined || sharedWithLegacy || surface.state === "pending") return undefined;
    if (surface.state === "legacy") return resolve(`/circles/${data.slug}`);
    if (view !== "board" && view !== "table") return undefined;

    return circleChatConversationsUrlFromLegacyView({
      url: new URL(page.url),
      teamSlug: data.slug,
      view,
    });
  });

  usePrefetch(() => ({
    queries:
      pendingConversationId === undefined
        ? undefined
        : queries.posts.thisPost({ postId: pendingConversationId }),
    ttl: "1m",
  }));

  $effect(() => {
    if (legacyViewRedirect === undefined) return;

    void goto(legacyViewRedirect, { replaceState: true });
  });
</script>

<CircleVisitTracker slug={data.slug} />

{#if onConversation && surface.state === "legacy"}
  {@render children?.()}
{:else if legacy}
  <TeamWrapper teamSlug={data.slug}> {@render children?.()} </TeamWrapper>
{:else if view !== undefined && view !== "board" && view !== "table" && surface.state === "chat"}
  {#key data.slug}
    <CircleShell slug={data.slug} {view} {conversationId}>
      <CircleViewPage slug={data.slug} {view} {conversationId}>
        {@render children?.()}
      </CircleViewPage>
    </CircleShell>
  {/key}
{/if}
