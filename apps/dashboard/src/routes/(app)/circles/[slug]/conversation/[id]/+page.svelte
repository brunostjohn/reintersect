<script lang="ts">
  import { Skeleton, SkeletonContext } from "@reintersect/ui";
  import { ChevronLeft } from "@reintersect/ui/icons";
  import type { PageProps } from "./$types";
  import { MessageBoardPost } from "$lib/components/teams";
  import { edenRaw, queries, type InferOutput } from "$lib/backendClient";
  import { reactiveQueryArgs, useEdenWebSocket, useSession, useTitleOverride } from "$lib/hooks";
  import { createQuery, useQueryClient, type InfiniteData } from "@tanstack/svelte-query";
  import SuperJSON from "superjson";
  import { onMount } from "svelte";
  import { generateHTML, type JSONContent } from "@tiptap/core";
  import { getExtensions } from "@reintersect/ui/extensions";
  import { dev } from "$app/environment";
  import { useZeroQuery } from "$lib/components/zero";
  import { thisPost } from "@reintersect/backend/zeroSchema";

  const { data }: PageProps = $props();
  const session = useSession();
  const options = $derived(
    queries
      .team({ slug: data.teamSlug })
      .messageBoardPost({ postId: data.postId })
      .get.queryOptions()
  );
  const postQuery = createQuery(reactiveQueryArgs(() => options));
  const zeroQuery = useZeroQuery(() =>
    thisPost(
      {
        memberId: $session.data?.member?.id,
        orgId: $session.data?.session?.activeOrganizationId,
        userId: $session.data?.member?.userId,
      },
      data.postId
    )
  );

  let getSocket = $state(() =>
    edenRaw.team({ slug: data.teamSlug }).listenMessageBoardPost.subscribe()
  );

  $effect(() => {
    getSocket = () => edenRaw.team({ slug: data.teamSlug }).listenMessageBoardPost.subscribe();
  });

  const queryClient = useQueryClient();

  const postSocket = useEdenWebSocket(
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

  let getCommentSocket = $state(() =>
    edenRaw
      .team({ slug: data.teamSlug })
      .messageBoardPost({ postId: data.postId })
      .listenComments.subscribe()
  );

  $effect(() => {
    getCommentSocket = () =>
      edenRaw
        .team({ slug: data.teamSlug })
        .messageBoardPost({ postId: data.postId })
        .listenComments.subscribe();
  });

  const commentSocket = useEdenWebSocket(
    () => getCommentSocket,
    () => ({
      onMessage: async (_, { data: newData }) => {
        if (newData.type !== "comment") return;

        type Comment =
          InferOutput["team"][":slug"]["messageBoardPost"][":postId"]["infiniteComments"]["get"]["comments"][number];
        type InfiniteComments = InfiniteData<
          InferOutput["team"][":slug"]["messageBoardPost"][":postId"]["infiniteComments"]["get"]
        >;
        const queryKey = queries
          .team({ slug: data.teamSlug })
          .messageBoardPost({ postId: data.postId })
          .infiniteComments.get.infiniteQueryOptions({ query: { limit: 50 } }).queryKey;

        type CommentMessage =
          | { type: "deleteComment"; commentId: string }
          | { type: "updateComment"; comment: Comment }
          | { type: "createComment"; comment: Comment };

        const parsedData = SuperJSON.parse(newData.content) as CommentMessage;

        if (parsedData.type === "deleteComment") {
          queryClient.setQueryData<InfiniteComments>(queryKey, (oldData) => {
            if (!oldData) return oldData;

            return {
              ...oldData,
              pages: oldData.pages.map((page) => ({
                ...page,
                comments: page.comments.filter((comment) => comment.id !== parsedData.commentId),
              })),
            };
          });

          await queryClient.invalidateQueries({ queryKey });
          await queryClient.refetchQueries({ queryKey });

          return;
        }

        if (parsedData.type === "updateComment") {
          queryClient.setQueryData<InfiniteComments>(queryKey, (oldData) => {
            if (!oldData) return oldData;

            return {
              ...oldData,
              pages: oldData.pages.map((page) => ({
                ...page,
                comments: page.comments.map((comment) =>
                  comment.id === parsedData.comment.id ? parsedData.comment : comment
                ),
              })),
            };
          });

          await queryClient.invalidateQueries({ queryKey });
          await queryClient.refetchQueries({ queryKey });

          return;
        }

        if (parsedData.type === "createComment") {
          queryClient.setQueryData<InfiniteComments>(queryKey, (oldData) => {
            if (!oldData) return oldData;

            return {
              ...oldData,
              pages: [...oldData.pages, { nextCursor: null, comments: [parsedData.comment] }],
            };
          });

          await queryClient.invalidateQueries({ queryKey });
          await queryClient.refetchQueries({ queryKey });

          return;
        }
      },
    })
  );

  const titleStore = useTitleOverride();

  onMount(() => {
    const unsub = postQuery.subscribe((data) => {
      try {
        const html = generateHTML(
          data.data?.title as JSONContent,
          getExtensions("title", {
            editable: false,
            autofocus: false,
            smallerHeadings: true,
            disableDragHandle: true,
            disableDefaultExtensions: false,
          })
        ).replace(/<[^>]+>/g, "");

        titleStore.title = `${html} | ${data.data?.team.emoji}${data.data?.team.name} | Reintersect`;
      } catch (error) {
        if (dev) console.error(error);
      }
    });

    return () => {
      unsub();
      titleStore.clear();
    };
  });
</script>

<button
  onclick={() => history.back()}
  class="text-muted-foreground hover:text-primary mb-4 flex items-center text-sm transition-all"
>
  <ChevronLeft class="size-4" />Go back
</button>

{#if zeroQuery.current && zeroQuery.details.type === "complete"}
  <MessageBoardPost post={zeroQuery.current} teamSlug={data.teamSlug} expandComments />
{:else}
  <SkeletonContext group="messageBoardPost" timeToShowMs={1000}>
    <Skeleton class="h-[32rem] w-full" />
  </SkeletonContext>
{/if}
