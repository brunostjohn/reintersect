<script lang="ts">
  import { goto } from "$app/navigation";
  import { queries, type InferOutput } from "$lib/backendClient";
  import { createNonPropagatingHandler } from "$lib/utils";
  import { Button, cn, mergeProps, Popover, Tooltip, type Emoji } from "@reintersect/ui";
  import { Smile } from "@reintersect/ui/icons";
  import MessageBoardPostReactionPicker from "./MessageBoardPostReactionPicker.svelte";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { reactiveQueryArgs, useSession } from "$lib/hooks";
  import {
    optimisticCreateReactionInfinite,
    optimisticCreateReactionNonInfinite,
    optimisticRevertReactionInfinite,
    optimisticRevertReactionNonInfinite,
  } from "./reactionMutations";
  import { toast } from "svelte-sonner";
  import { captureException } from "@sentry/sveltekit";

  interface Props {
    comment: Exclude<
      InferOutput["team"][":slug"]["messageBoardPost"][":postId"]["infiniteComments"]["get"]["comments"][number],
      Response
    > & { isPending: boolean };
    postId: string;
    teamSlug: string;
    onSubmitReaction?: (e: Emoji) => void;
    viewingInfinite?: boolean;
  }

  const { comment, teamSlug, postId, onSubmitReaction, viewingInfinite = false }: Props = $props();

  const shouldDisable = $derived(comment.isPending);
  let reactionPickerOpen = $state(false);
  const handlePressAddReaction = () => {
    //
  };

  //   const reactionMutationOptions = $derived(
  //     queries
  //       .team({ slug: teamSlug })
  //       .messageBoardPost({ postId: post.id })
  //       .reaction.post.mutationOptions()
  //   );
  //   const reactionMutation = createMutation(reactiveQueryArgs(() => reactionMutationOptions));

  //   const infiniteQueryOptions = $derived(
  //     queries.team({ slug: teamSlug }).infiniteMessageBoardPost.get.infiniteQueryOptions({
  //       query: { limit: 10 },
  //     })
  //   );

  //   const nonInfiniteQueryOptions = $derived(
  //     queries.team({ slug: teamSlug }).messageBoardPost({ postId: post.id }).get.queryOptions()
  //   );

  //   const queryStoreOptions = $derived(
  //     viewingInfinite
  //       ? queries.team({ slug: teamSlug }).infiniteMessageBoardPost.get.infiniteQueryOptions({
  //           query: { limit: 10 },
  //         })
  //       : queries.team({ slug: teamSlug }).messageBoardPost({ postId: post.id }).get.queryOptions()
  //   );
  //   const queryClient = useQueryClient();
  //   const session = useSession();
  //   const handleSubmitReaction = async (e: Emoji) => {
  //     reactionPickerOpen = false;
  //     await queryClient.cancelQueries(queryStoreOptions);
  //     if (!viewingInfinite) {
  //       optimisticCreateReactionNonInfinite(
  //         e.skins[0].native,
  //         queryClient,
  //         session,
  //         teamSlug,
  //         post.id
  //       );
  //     } else {
  //       optimisticCreateReactionInfinite(e.skins[0].native, queryClient, session, teamSlug, post.id);
  //     }
  //     await $reactionMutation.mutateAsync(
  //       { emoji: e.skins[0].native },
  //       {
  //         onSuccess: async () => {
  //           await queryClient.invalidateQueries(infiniteQueryOptions);
  //           await queryClient.invalidateQueries(nonInfiniteQueryOptions);
  //           await queryClient.refetchQueries(infiniteQueryOptions);
  //           await queryClient.refetchQueries(nonInfiniteQueryOptions);
  //         },
  //         onError: async (error) => {
  //           if (!viewingInfinite) {
  //             optimisticRevertReactionNonInfinite(
  //               e.skins[0].native,
  //               queryClient,
  //               session,
  //               teamSlug,
  //               post.id
  //             );
  //           } else {
  //             optimisticRevertReactionInfinite(
  //               e.skins[0].native,
  //               queryClient,
  //               session,
  //               teamSlug,
  //               post.id
  //             );
  //           }
  //           toast.error("Failed to add reaction");
  //           captureException(error);

  //           await queryClient.invalidateQueries(infiniteQueryOptions);
  //           await queryClient.invalidateQueries(nonInfiniteQueryOptions);
  //           await queryClient.refetchQueries(infiniteQueryOptions);
  //           await queryClient.refetchQueries(nonInfiniteQueryOptions);
  //         },
  //       }
  //     );
  //     onSubmitReaction?.(e);
  //   };
</script>

<div class="mr-1 flex items-center">
  <!-- <Tooltip.Root delayDuration={700}>
      <Tooltip.Trigger>
        {#snippet child({ props })}
          <Button
            {...mergeProps(props, {
              onclick: createNonPropagatingHandler(handlePressAddReply),
            })}
            variant="ghost"
            disabled={shouldDisable}
            class="aspect-square h-fit w-fit rounded-full p-2 text-muted-foreground transition-colors hover:text-primary"
          >
            <MessageCircle class="!size-5" />
          </Button>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content class="bg-opacity-10 backdrop-blur-md backdrop-saturate-150">
        <p>Add a reply</p>
      </Tooltip.Content>
    </Tooltip.Root> -->
  <Tooltip.Root delayDuration={700}>
    <Tooltip.Trigger>
      {#snippet child({ props: tooltipProps })}
        <MessageBoardPostReactionPicker bind:open={reactionPickerOpen}>
          <Popover.Trigger>
            {#snippet child({ props: popoverProps })}
              <Button
                {...mergeProps(tooltipProps, popoverProps, {
                  onclick: createNonPropagatingHandler(handlePressAddReaction),
                })}
                variant="ghost"
                disabled={shouldDisable}
                class={cn(
                  "hover:text-primary aspect-square h-fit w-fit rounded-full p-1 transition-colors",
                  reactionPickerOpen ? "text-primary" : "text-muted-foreground"
                )}
              >
                <Smile class="!size-4" />
              </Button>
            {/snippet}
          </Popover.Trigger>
        </MessageBoardPostReactionPicker>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content class="bg-opacity-10 backdrop-blur-md backdrop-saturate-150">
      <p>Add a reaction</p>
    </Tooltip.Content>
  </Tooltip.Root>
</div>
