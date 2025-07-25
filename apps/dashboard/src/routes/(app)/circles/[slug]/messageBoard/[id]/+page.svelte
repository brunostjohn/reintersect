<script lang="ts">
  import { Skeleton, SkeletonContext } from "@reintersect/ui";
  import { ChevronLeft } from "@reintersect/ui/icons";
  import type { PageProps } from "./$types";
  import { MessageBoardPost } from "$lib/components/teams";
  import { edenRaw, queries, type InferOutput } from "$lib/backendClient";
  import { reactiveQueryArgs, useEdenWebSocket } from "$lib/hooks";
  import { createQuery, useQueryClient } from "@tanstack/svelte-query";
  import SuperJSON from "superjson";

  const { data }: PageProps = $props();
  const options = $derived(
    queries
      .team({ slug: data.teamSlug })
      .messageBoardPost({ postId: data.postId })
      .get.queryOptions()
  );
  const postQuery = createQuery(reactiveQueryArgs(() => options));

  let getSocket = $state(() =>
    edenRaw.team({ slug: data.teamSlug }).listenMessageBoardPost.subscribe()
  );

  $effect(() => {
    getSocket = () => edenRaw.team({ slug: data.teamSlug }).listenMessageBoardPost.subscribe();
  });

  const queryClient = useQueryClient();

  useEdenWebSocket(
    () => getSocket,
    () => ({
      onMessage: async (_, { data }) => {
        const { message } = data as { message: string };
        if (!(typeof message === "string")) return;
        const parsedData = SuperJSON.parse(message) as {
          type: "update";
          post: InferOutput["team"][":slug"]["messageBoardPost"][":postId"]["get"];
        };
        if (parsedData.type !== "update") return;

        queryClient.setQueryData(options.queryKey, (oldData) => {
          if (!oldData) return oldData;

          return parsedData.post;
        });
      },
    })
  );
</script>

<a
  href="../"
  class="text-muted-foreground hover:text-primary mb-4 flex items-center text-sm transition-all"
>
  <ChevronLeft class="size-4" />Go back
</a>
{#if $postQuery.data}
  <MessageBoardPost post={$postQuery.data} teamSlug={data.teamSlug} expandComments />
{:else}
  <SkeletonContext group="messageBoardPost" timeToShowMs={1000}>
    <Skeleton class="h-[32rem] w-full" />
  </SkeletonContext>
{/if}
