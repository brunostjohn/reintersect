<script lang="ts">
  import type { queries } from "@reintersect/backend/zero";
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { JSONContent } from "@tiptap/core";
  import { Avatar, Command } from "@reintersect/ui";
  import removeMarkdown from "remove-markdown";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { convertToMarkdown } from "$lib/markdownConvert";
  import { wrapApollo } from "$lib/utils";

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
      <Avatar.Root class="size-4">
        <Avatar.Image src={wrapApollo(item.selectedPost?.author?.user?.image)} />
        <Avatar.Fallback class="text-[0.4rem]">
          {item.selectedPost?.author?.user?.firstName
            ?.charAt(0)
            .toUpperCase()}{item.selectedPost?.author?.user?.lastName?.charAt(0).toUpperCase()}
        </Avatar.Fallback>
      </Avatar.Root>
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
