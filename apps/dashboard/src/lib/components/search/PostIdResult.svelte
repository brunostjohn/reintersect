<script lang="ts">
  import type { queries } from "@reintersect/backend/zero";
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { JSONContent } from "@tiptap/core";
  import { Command } from "@reintersect/ui";
  import removeMarkdown from "remove-markdown";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { convertToMarkdown } from "$lib/markdownConvert";

  interface Props {
    item: NonNullable<QueryResultType<typeof queries.searches>>[number];
  }

  const { item }: Props = $props();

  const handleSelect = () => {
    goto(
      resolve(`/circles/${item.selectedPost!.team!.slug}/conversation/${item.selectedPost!.id}`),
    );
  };

  const renderedTitle = $derived(
    item.selectedPost?.title
      ? removeMarkdown(convertToMarkdown(item.selectedPost?.title as JSONContent, "title"))
      : "",
  );
</script>

{#if item.selectedPost}
  <Command.Item
    value={item.selectedPost.id}
    onSelect={handleSelect}
    class="max-w-full flex-col items-start gap-0 overflow-x-hidden"
  >
    <div class="mb-1 flex items-center gap-1 text-xs text-muted-foreground">
      <AvatarWrapper memberId={item.selectedPost.authorId} class="size-4" />
      <p>
        {item.selectedPost?.author?.user?.firstName}
        in {item.selectedPost?.team?.emoji}
        {item
          .selectedPost?.team?.name}
      </p>
    </div>
    <p class="mb-0.5">{renderedTitle}</p>
  </Command.Item>
{/if}
