<script lang="ts">
  import type { PaneOpening } from "./paneRows";
  import { MaybeStaticContent, READ_ONLY_RICH_TEXT_CONFIG } from "@reintersect/tiptap-svelte";
  import { REPLY_IMAGE_COLUMN } from "@reintersect/tiptap-svelte/imageColumns";
  import { Timestamp } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { provideOpeningReferenceHost } from "$lib/components/circleChat/chat/chatReferenceHosts.svelte";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { ActorAvatar, ActorChip } from "$lib/components/identity";
  import PostReactionList from "$lib/components/reactions/PostReactionList.svelte";
  import PostReactionPickerButton from "$lib/components/teams/postView/PostReactionPickerButton.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    opening: PaneOpening;
  }

  const { opening }: Props = $props();

  const circleWritable = useCircleWritable();
  provideOpeningReferenceHost({
    postId: () => opening.postId,
    content: () => opening.content,
  });

  const postQuery = useZeroQuery(() => queries.posts.thisPost({ postId: opening.postId }));
  const post = $derived(
    !postQuery.stale && postQuery.current?.id === opening.postId ? postQuery.current : undefined,
  );
  const reactable = $derived(
    post !== undefined && (post.reactions.length > 0 || circleWritable.current),
  );
</script>

<div class="px-4 pb-1 pt-3" data-circle-pane-opening={opening.postId}>
  <div class="flex gap-3">
    <div class="w-8 shrink-0">
      <ActorAvatar identity={opening.author.identity} sizes="32px" class="size-8" presence />
    </div>

    <div class="min-w-0 flex-1">
      <div class="flex min-w-0 items-center gap-2">
        <p class="truncate text-sm font-semibold leading-5">{opening.author.name}</p>
        <ActorChip identity={opening.author.identity} size="row" />
        <Timestamp
          size="xs"
          time={opening.createdAt}
          variant="timeOfDay"
          live={false}
          class="shrink-0"
        />
      </div>

      <MaybeStaticContent
        content={opening.content}
        memoKey={opening.memoKey}
        type="posts"
        config={READ_ONLY_RICH_TEXT_CONFIG}
        imageColumn={REPLY_IMAGE_COLUMN}
        class="text-sm"
      />

      {#if post && reactable}
        <div
          class="mt-1.5 flex min-h-7 flex-wrap items-center gap-1 animate-in fade-in-0 duration-150 motion-reduce:animate-none"
          data-circle-pane-opening-reactions=""
        >
          <PostReactionList {post} />
          {#if circleWritable.current}
            <PostReactionPickerButton {post} compact />
          {/if}
        </div>
      {/if}
    </div>
  </div>
</div>
