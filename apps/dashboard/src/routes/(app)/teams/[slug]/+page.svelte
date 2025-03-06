<script lang="ts">
  import { Separator, Skeleton } from "@reintersect/ui";
  import { eden, reactiveQueryArgs } from "$lib";
  import type { PageProps } from "./$types";
  import { TeamSidebar, NewPost, MessageBoardPost } from "$lib/components/teams";
  import { useNewTeamPost, useSession } from "$lib/hooks";

  const { data }: PageProps = $props();

  const teamQuery = eden.team(reactiveQueryArgs(() => ({ slug: data.slug }))).get.createQuery();
  const teamMessageBoardPostQuery = eden
    .team(reactiveQueryArgs(() => ({ slug: data.slug })))
    .infiniteMessageBoardPost.get.createInfiniteQuery(
      {
        limit: 10,
      },
      {
        getNextPageParam: (lastPage) => lastPage?.nextCursor,
      }
    );

  const utils = eden.getUtils();
  const { user } = useSession();

  useNewTeamPost(() => ({ slug: data.slug, utils, userId: user?.id }));
</script>

{#if $teamQuery.data}
  {@const { emoji, name, memberCount, members } = $teamQuery.data}
  <div class="relative mt-16 w-full px-8 pb-4">
    <p class="mb-2 text-7xl">{emoji}</p>
    <p class="text-4xl font-bold">{name}</p>
    <div class="mt-6 flex w-full gap-4">
      <div class="w-[70%]">
        <NewPost teamName={name} teamSlug={data.slug} />
        <div class="mt-8 flex flex-col gap-4">
          {#if $teamMessageBoardPostQuery.data}
            {#each $teamMessageBoardPostQuery.data.pages ?? [] as { posts }}
              {#each posts as post}
                <MessageBoardPost {post} teamSlug={data.slug} />
              {/each}
            {/each}
          {/if}
        </div>
      </div>
      <Separator orientation="vertical" class="bg-muted-foreground/30" />
      <TeamSidebar {memberCount} {members} />
    </div>
  </div>
{:else}
  <div class="relative mt-16 w-full px-8">
    <Skeleton class="mb-2 h-20 w-20" />
    <Skeleton class="h-10 w-64" />
  </div>
{/if}
