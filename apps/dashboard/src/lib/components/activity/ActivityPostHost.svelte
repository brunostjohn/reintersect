<script lang="ts">
  import type { ActivityCircleView, HeaderSlots } from "./types";
  import { ConversationPostView } from "$lib/components/teams/postView";
  import { setAppShellContext } from "$lib/stores/appShell.svelte";

  interface Props {
    circle: ActivityCircleView;
    postId: string;
    title: string;
    slots: HeaderSlots;
  }

  const { circle, postId, title, slots }: Props = $props();

  const shell = setAppShellContext();

  let scroller = $state<HTMLElement | null>(null);

  $effect(() => {
    shell.mainContent = scroller;
  });
</script>

<div class="flex h-full min-h-0 w-full flex-col" data-activity-live="post">
  <header
    class="flex min-w-0 shrink-0 items-center gap-1 border-b border-border/70 py-2 pe-2 ps-3 [@container_activity_(min-width:48rem)]:ps-4"
  >
    {@render slots.leading()}
    <div class="flex min-w-0 flex-1 flex-col gap-0.5">
      <h2 class="truncate text-sm font-semibold leading-5 text-foreground">{title}</h2>
      {@render slots.reason()}
    </div>
    {@render slots.actions()}
  </header>

  <div
    bind:this={scroller}
    class="relative min-h-0 flex-1 overflow-y-auto overscroll-contain"
    data-activity-post-scroller=""
  >
    {#if scroller}
      <ConversationPostView {postId} teamSlug={circle.slug} />
    {/if}
  </div>
</div>
