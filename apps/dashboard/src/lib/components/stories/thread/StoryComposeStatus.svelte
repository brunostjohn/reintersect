<script lang="ts">
  import type { StoryComposeView } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { storyComposeLine, storyComposeStalled } from "./storyCompose";

  interface Props {
    view: StoryComposeView;
    onretry: () => void;
    ondismiss: () => void;
  }

  const { view, onretry, ondismiss }: Props = $props();

  const stalled = $derived(storyComposeStalled(view.state));
  const working = $derived(
    view.state === "finding"
      ? m.stories_page_compose_finding({ prompt: view.prompt })
      : m.stories_page_compose_writing(),
  );
  const why = $derived(
    view.state === "empty"
      ? m.stories_page_compose_empty_body()
      : m.stories_page_compose_failed_body({ failure: view.failure }),
  );
</script>

<div
  class="flex min-h-72 flex-col items-center justify-center gap-3 px-6 py-16 text-center"
  data-story-compose-status={view.state}
>
  {#if !stalled}
    <LoaderCircle
      class="size-5 animate-spin text-muted-foreground motion-reduce:animate-none"
      aria-hidden="true"
    />
  {/if}

  <div class="flex flex-col items-center gap-1" role="status">
    {#if stalled}
      <p class="m-0 text-sm font-medium text-foreground">{storyComposeLine(view.state)}</p>
      <p class="m-0 max-w-[42ch] text-balance text-[13px] leading-5 text-muted-foreground">
        {why}
      </p>
    {:else}
      <p
        class="m-0 line-clamp-3 max-w-[46ch] text-balance text-sm leading-6 text-muted-foreground [overflow-wrap:anywhere]"
      >
        {working}
      </p>
    {/if}
  </div>

  {#if stalled}
    <div class="mt-1 flex items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        class="h-8 px-3 text-[13px] [@media(pointer:coarse)]:h-9"
        onclick={onretry}
      >
        {m.common_actions_try_again()}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        class="h-8 px-3 text-[13px] [@media(pointer:coarse)]:h-9"
        onclick={ondismiss}
      >
        {m.common_actions_dismiss()}
      </Button>
    </div>
  {/if}
</div>
