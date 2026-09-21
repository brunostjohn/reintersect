<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import PostIdResult from "./PostIdResult.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Search/Post result",
    component: PostIdResult,
    parameters: { layout: "fullscreen" },
  });
</script>

<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import { Command } from "@reintersect/ui";

  type SearchResult = NonNullable<QueryResultType<typeof queries.searches>>[number];

  const item = (user: Record<string, unknown> | null) =>
    ({
      id: "search-story",
      postId: "post-story",
      query: "launch",
      type: "post",
      selectedPost: {
        id: "post-story",
        authorId: "member-story",
        author: { user },
        team: { emoji: "🌱", name: "Product", slug: "product" },
        title: {
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: "Launch plan" }] }],
        },
      },
    }) as unknown as SearchResult;
</script>

<Story asChild name="Joined user">
  <AvatarDataStoryProvider>
    <Command.Root>
      <Command.List>
        <PostIdResult
          item={item({ firstName: "Ada", lastName: "Lovelace", name: "Ada Lovelace", image: null })}
        />
      </Command.List>
    </Command.Root>
  </AvatarDataStoryProvider>
</Story>

<Story asChild name="Joined user unavailable">
  <AvatarDataStoryProvider>
    <Command.Root>
      <Command.List><PostIdResult item={item(null)} /></Command.List>
    </Command.Root>
  </AvatarDataStoryProvider>
</Story>
