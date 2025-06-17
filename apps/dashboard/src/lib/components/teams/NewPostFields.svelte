<script lang="ts">
  import { ChevronLeft, LoaderCircle, Send } from "@reintersect/ui/icons";
  import { Button, Tooltip } from "@reintersect/ui";
  import type { JSONContent } from "@tiptap/core";
  import { Tiptap } from "$lib/components/ui";
  import { createPostMutation } from "./newPostMutation.svelte";
  import { eden } from "$lib/backendClient";

  interface Props {
    onclick?: () => void;
    onsubmit?: () => void;
    teamSlug: string;
  }

  const { onclick = () => {}, onsubmit = () => {}, teamSlug }: Props = $props();

  let title = $state("");
  let content = $state<JSONContent | null>(null);
  const isSubmittable = $derived(
    title.trim().length > 0 && content !== null && "content" in (content?.content?.[0] ?? {})
  );

  const utils = eden.getUtils();

  const postMutation = createPostMutation(utils, () => ({
    teamSlug,
    onsubmit: () => {
      title = "";
      content = null;
      onsubmit();
    },
  }));

  const handleSubmit = async () => {
    if (!isSubmittable || !content) return;
    await $postMutation.mutateAsync({ title, content });
  };

  let tiptapFocused = $state(false);
  let titleFocused = $state(false);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const anyFocused = $derived(tiptapFocused || titleFocused);

  const handleFocusChange = (focus: boolean) => {
    tiptapFocused = focus;
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && e.metaKey) {
      e.preventDefault();
      e.stopPropagation();
      handleSubmit();
    }
  };
</script>

<svelte:window onkeydown={handleKeyDown} />

<div class="mb-4 flex items-center justify-between">
  <button
    class="text-muted-foreground hover:text-primary -ml-1 flex items-center gap-1 text-sm transition-all"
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
  onfocus={() => (titleFocused = true)}
  onblur={() => (titleFocused = false)}
/>
<div class="mb-6 mr-4 flex gap-2">
  <Tiptap bind:json={content} onFocusChange={handleFocusChange} />
</div>
