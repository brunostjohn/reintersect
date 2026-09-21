<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import MemberResult from "./MemberResult.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Search/Member result",
    component: MemberResult,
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
      memberId: "member-story",
      query: "Ada",
      type: "member",
      selectedMember: {
        id: "member-story",
        user,
      },
    }) as unknown as SearchResult;
</script>

<Story asChild name="Joined user">
  <AvatarDataStoryProvider>
    <Command.Root>
      <Command.List>
        <MemberResult
          item={item({ firstName: "Ada", lastName: "Lovelace", name: "Ada Lovelace", image: null })}
        />
      </Command.List>
    </Command.Root>
  </AvatarDataStoryProvider>
</Story>

<Story asChild name="Joined user unavailable">
  <AvatarDataStoryProvider>
    <Command.Root>
      <Command.List><MemberResult item={item(null)} /></Command.List>
    </Command.Root>
  </AvatarDataStoryProvider>
</Story>
