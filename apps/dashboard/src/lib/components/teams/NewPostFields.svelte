<script lang="ts">
  import { ChevronLeft, LoaderCircle, Send } from "@reintersect/ui/icons";
  import { Button, Tooltip } from "@reintersect/ui";
  import { Tiptap } from "$lib/components/ui";
  import type { JSONContent } from "@tiptap/core";
  import { eden, edenMutate } from "$lib/backendClient";
  import { captureException } from "@sentry/sveltekit";
  import { toast } from "svelte-sonner";
  import { dev } from "$app/environment";
  import { reactiveQueryArgs } from "$lib/hooks.svelte";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";

  interface Props {
    onclick?: () => void;
    onsubmit?: () => void;
    teamSlug: string;
  }

  const { onclick = () => {}, onsubmit = () => {}, teamSlug }: Props = $props();

  let title = $state("");
  let content = $state<JSONContent | null>(null);
  let isSubmittable = $derived(
    title.trim().length > 0 && content !== null && "content" in (content?.content?.[0] ?? {})
  );

  const utils = eden.getUtils();

  const postMutation = createMutation(
    reactiveQueryArgs(() => ({
      mutationKey: ["messageBoardPost", "post", "create", teamSlug],
      mutationFn: async ({ title, content }: { title: string; content: JSONContent }) => {
        const { data, error } = await edenMutate.team({ slug: teamSlug }).messageBoardPost.post({
          title,
          content,
        });

        if (error) {
          throw error;
        }

        return data;
      },
      onSuccess: async () => {
        title = "";
        content = null;
        await utils.team({ slug: teamSlug }).infiniteMessageBoardPost.get.invalidate();
        await utils.team({ slug: teamSlug }).infiniteMessageBoardPost.get.refetch();
        onsubmit();
      },
      onError: (error) => {
        console.error(error);
        captureException(error);
        toast.error("Failed to create post", {
          description: dev ? (error as Error).message : "Please try again later",
        });
        utils.team({ slug: teamSlug }).infiniteMessageBoardPost.get.invalidate();
        utils
          .team({ slug: teamSlug })
          .infiniteMessageBoardPost.get.setData({ limit: 10 }, (data) => {
            if (!data) return data;
            const post = data.posts.find((post) => post.pending);
            if (!post) return data;

            return {
              ...data,
              pages: [
                {
                  posts: data.posts.filter((post) => !post.pending),
                  nextCursor: data.nextCursor,
                },
                {
                  posts: data.posts.filter((post) => post.pending),
                  nextCursor: data.nextCursor,
                },
              ],
            };
          });
      },
      onMutate: ({ title, content }: { title: string; content: JSONContent }) => {
        utils.team({ slug: teamSlug }).infiniteMessageBoardPost.get.cancel();
        utils
          .team({ slug: teamSlug })
          .infiniteMessageBoardPost.get.setInfiniteData({ limit: 10 }, (data) => {
            if (!data) return data;
            const newPost = {
              id: crypto.randomUUID(),
              title,
              content,
              createdAt: new Date(),
              updatedAt: new Date(),
              pending: true,
              author: {
                user: {
                  id: crypto.randomUUID(),
                  name: "Anonymous",
                },
              },
            };

            console.log(data);

            return {
              ...data,
              pages: [
                {
                  posts: [newPost],
                  nextCursor: newPost.id,
                },
                ...data.pages,
              ],
            };
          });
      },
    }))
  );

  const handleSubmit = async () => {
    if (!isSubmittable || !content) return;

    await $postMutation.mutateAsync({ title, content });
  };
</script>

<div class="mb-4 flex items-center justify-between">
  <button
    class="-ml-1 flex items-center gap-1 text-sm text-muted-foreground transition-all hover:text-primary"
    {onclick}
  >
    <ChevronLeft class="h-4 w-4" /> Go back
  </button>
  <Tooltip.Root delayDuration={200}>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        <Button
          {...props}
          class="align-center flex aspect-square h-fit items-center justify-center rounded-full bg-violet-500/50 !p-2 leading-none tracking-tighter transition-all hover:bg-violet-500"
          variant="secondary"
          disabled={!isSubmittable || $postMutation.isPending}
          onclick={handleSubmit}
        >
          {#if $postMutation.isPending}
            <LoaderCircle class="size-4 animate-spin" />
          {:else}
            <Send class="size-4" />
          {/if}
        </Button>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content>Post</Tooltip.Content>
  </Tooltip.Root>
</div>
<input
  class="mx-4 mb-2 w-full bg-transparent text-3xl font-bold !outline-none !ring-0 placeholder:text-3xl placeholder:font-bold"
  type="text"
  placeholder="What is this post about?"
  bind:value={title}
/>
<div class="mb-6 mr-4 flex gap-2">
  <Tiptap bind:json={content} />
</div>
