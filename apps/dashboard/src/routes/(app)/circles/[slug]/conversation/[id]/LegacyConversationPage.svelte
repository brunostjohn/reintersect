<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { conversationTitleLabel } from "@reintersect/tiptap-svelte";
  import { queries } from "@reintersect/zero";
  import { onDestroy } from "svelte";
  import { page } from "$app/state";
  import { revealCallsBlock } from "$lib/components/calls/block/revealCallsBlock";
  import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
  import { ConversationPostView } from "$lib/components/teams/postView";
  import { useZeroQuery } from "$lib/components/zero";
  import { useTitle } from "$lib/hooks";
  import { useAppStartupReady } from "$lib/stores/appStartup.svelte";

  interface Props {
    postId: string;
    teamSlug: string;
  }

  const { postId, teamSlug }: Props = $props();

  const thisPostQuery = useZeroQuery(() => queries.posts.thisPost({ postId }));
  const circleConnection = useCircleConnection(() => thisPostQuery.current?.teamId);
  useAppStartupReady(
    () =>
      !thisPostQuery.stale &&
      (thisPostQuery.current?.id === postId ||
        thisPostQuery.complete ||
        thisPostQuery.error !== undefined),
    "post",
  );

  const callRequest: { handled: string; stopReveal: () => void } = {
    handled: "",
    stopReveal: () => undefined,
  };
  const requestedCallId = $derived(page.url.searchParams.get("call"));

  $effect(() => {
    const callId = requestedCallId;
    const { current, complete } = thisPostQuery;

    if (callId === null || !current || !complete) return;
    if (callRequest.handled === `${current.id}:${callId}`) return;

    callRequest.handled = `${current.id}:${callId}`;
    callRequest.stopReveal();
    callRequest.stopReveal = revealCallsBlock({ postId: current.id, callId });
  });

  onDestroy(() => callRequest.stopReveal());

  useTitle((titleStore) => {
    if (thisPostQuery.current?.title) {
      try {
        const title = conversationTitleLabel(
          thisPostQuery.current,
          m.common_labels_untitled_post(),
        );
        const counterpart = circleConnection.identity?.counterpart;

        titleStore.title = m.circles_conversation_page_title({
          title,
          emoji: counterpart ? "" : `${thisPostQuery.current?.team?.emoji}`,
          name: counterpart?.displayName ?? `${thisPostQuery.current?.team?.name}`,
        });
      } catch {
        // Title generation is best-effort; leave the existing title unchanged on malformed content.
      }
    }
  });
</script>

<ConversationPostView {postId} {teamSlug} />
