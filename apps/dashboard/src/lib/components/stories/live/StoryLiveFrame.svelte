<script lang="ts">
  import type { StoryLiveKind } from "@reintersect/effect/schema";
  import type { Snippet } from "svelte";
  import type { StoryLiveState, StoryLiveToggle } from "./livePaging";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";
  import { prefersReducedMotion } from "svelte/motion";
  import { fade } from "svelte/transition";
  import {
    STORY_ASIDE_ACTION_CLASS,
    STORY_ASIDE_HEADER_CLASS,
    STORY_ASIDE_HEADING_CLASS,
  } from "$lib/components/stories/aside/asidePanelClasses";
  import { useStoryDocumentReady } from "$lib/components/stories/document/storyDocumentReadiness.svelte";

  interface Props {
    kind: StoryLiveKind;
    title: string;
    state: StoryLiveState;
    toggle?: StoryLiveToggle;
    onmore?: () => void;
    onfewer?: () => void;
    onretry: () => void;
    children: Snippet;
  }

  const {
    kind,
    title,
    state,
    toggle = "none",
    onmore,
    onfewer,
    onretry,
    children,
  }: Props = $props();

  const headingId = $props.id();

  useStoryDocumentReady({ key: "live-block", ready: () => state !== "loading" });

  const reveal = $derived({ duration: prefersReducedMotion.current ? 0 : 150 });
</script>

{#if state === "ready" || state === "error"}
  <section
    class="flex min-w-0 flex-col text-foreground"
    aria-labelledby={headingId}
    data-story-live-block={kind}
    data-state={state}
    in:fade={reveal}
  >
    <header class={STORY_ASIDE_HEADER_CLASS}>
      <h3 id={headingId} class={STORY_ASIDE_HEADING_CLASS}>{title}</h3>
      {#if state === "ready" && toggle === "more"}
        <button type="button" class={cn(STORY_ASIDE_ACTION_CLASS, "-me-1.5")} onclick={onmore}>
          {m.stories_document_live_show_more()}
        </button>
      {:else if state === "ready" && toggle === "fewer"}
        <button type="button" class={cn(STORY_ASIDE_ACTION_CLASS, "-me-1.5")} onclick={onfewer}>
          {m.common_actions_show_fewer()}
        </button>
      {/if}
    </header>

    {#if state === "ready"}
      <div class="mt-0.5 flex min-w-0 flex-col">
        {@render children()}
      </div>
    {:else}
      <p
        class="m-0 flex items-center gap-1.5 text-[13px] leading-5 text-muted-foreground"
        role="alert"
      >
        {m.stories_document_live_failed()}
        <button
          type="button"
          class={cn(STORY_ASIDE_ACTION_CLASS, "text-foreground/80")}
          onclick={onretry}
        >
          {m.common_actions_try_again()}
        </button>
      </p>
    {/if}
  </section>
{/if}
