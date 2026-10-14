<script lang="ts">
  import type { Snippet } from "svelte";
  import type { CircleChatView } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import { conversationTitle } from "$lib/components/circleChat/rowLabels";
  import { useZeroQuery } from "$lib/components/zero";
  import { useCircle, useTitle } from "$lib/hooks";
  import { useRealtimeActivity } from "$lib/realtimeActivity";
  import { useAppStartup, useAppStartupReady } from "$lib/stores/appStartup.svelte";
  import { CIRCLE_CHAT_VIEW_TITLES } from "./circleViewItems";

  interface Props {
    slug: string;
    view: CircleChatView;
    conversationId?: string;
    children: Snippet;
  }

  const { slug, view, conversationId, children }: Props = $props();

  const circleState = useCircle(() => slug);
  const realtimeActivity = useRealtimeActivity();
  const startup = useAppStartup();
  const circle = $derived(circleState.circle);
  const teamId = $derived(circle?.id);
  const cardQuery = useZeroQuery(() =>
    circle && conversationId !== undefined
      ? queries.circleChat.card({ teamId: circle.id, postId: conversationId })
      : undefined,
  );
  const card = $derived(
    !cardQuery.stale && cardQuery.current?.id === conversationId ? cardQuery.current : undefined,
  );

  $effect(() => {
    if (teamId === undefined || startup?.pending) return;

    return realtimeActivity.registerViewingCircle({ teamId, view });
  });

  useAppStartupReady(() => {
    const query = circleState.thisCircleQuery;

    if (query.stale) return false;
    if (query.error || query.notFound) return true;

    return circle !== undefined;
  }, "circleChat.view");

  useTitle((titleStore) => {
    if (!(circle?.emoji && circle.name)) return;

    const names = { emoji: circle.emoji, name: circle.name };

    titleStore.title = card
      ? m.circles_conversation_page_title({ title: conversationTitle(card.titleText), ...names })
      : CIRCLE_CHAT_VIEW_TITLES[view](names);
  });
</script>

{@render children()}
