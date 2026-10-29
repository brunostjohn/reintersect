<script lang="ts">
  import type { Snippet } from "svelte";
  import type { StoryBlockRun } from "#svelte/nodes/story/types.ts";
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import { m } from "@reintersect/copy/messages";
  import { syncShimmerPhase } from "@reintersect/ui/attachments";
  import { cn } from "@reintersect/ui/utils";
  import { Option, Schema } from "effect";
  import { prefersReducedMotion } from "svelte/motion";
  import { fade } from "svelte/transition";
  import { useContentMutations } from "#svelte/adapters/contentMutations.ts";
  import { hasQueryData, settledQuery } from "#svelte/adapters/reactiveQuery.ts";
  import { markOffscreen } from "#svelte/nodes/blockUi/frame/offscreen.ts";
  import { useStoryEditorAdapter } from "#svelte/nodes/story/adapter.ts";
  import {
    STORY_AGENT_PROMPT_CLASS,
    STORY_AGENT_SUBMIT_CLASS,
  } from "#svelte/nodes/story/visual.ts";
  import { agentPromptPhase } from "./agentPromptState.ts";

  interface Props {
    blockId?: unknown;
    state?: unknown;
    empty?: boolean;
    editable?: boolean;
    contentAttributes?: Record<string, string>;
    onSubmit?: () => void;
    children?: Snippet;
  }

  const {
    blockId,
    state,
    empty = false,
    editable = true,
    contentAttributes,
    onSubmit,
    children,
  }: Props = $props();

  const promptBlockId = $derived(
    Option.getOrNull(Schema.decodeUnknownOption(Schema.NonEmptyString)(blockId)),
  );

  const adapter = useStoryEditorAdapter();
  const mutations = useContentMutations();
  const run = adapter?.runFor?.(() => promptBlockId) ?? settledQuery<StoryBlockRun>();

  const currentRun = $derived(hasQueryData(run) ? run.current : undefined);
  const phase = $derived(agentPromptPhase({ asked: state === "asked", run: currentRun }));
  const canSubmit = $derived(adapter?.ask !== undefined && mutations.enabled && editable);
  const retryRunId = $derived(
    phase === "failed" && adapter?.retry && mutations.enabled ? currentRun?.runId : undefined,
  );
  const agent = $derived(adapter?.agentNoun.title);
  const placeholder = $derived(
    agent === undefined ? undefined : m.editor_stories_agent_prompt_placeholder({ agent }),
  );
  const writing = $derived(
    agent === undefined
      ? m.editor_stories_agent_writing_anonymous()
      : m.editor_stories_agent_writing({ agent }),
  );
  const swap = $derived({ duration: prefersReducedMotion.current ? 0 : 150 });

  const retry = () => {
    if (retryRunId !== undefined) adapter?.retry?.({ runId: retryRunId });
  };
</script>

<div class={STORY_AGENT_PROMPT_CLASS} data-story-agent-prompt={phase} data-anchor-skip="">
  <div class="relative min-w-0 flex-1">
    <div
      class={cn(
        "min-h-[1lh] whitespace-break-spaces break-words",
        phase !== "draft" && "text-muted-foreground",
      )}
      {...contentAttributes}
    >
      {@render children?.()}
    </div>
    {#if empty && phase === "draft" && placeholder}
      <span
        class="pointer-events-none absolute inset-x-0 top-0 select-none truncate text-muted-foreground"
        contenteditable="false"
        aria-hidden="true"
        data-rei-copy-ignore
      >
        {placeholder}
      </span>
    {/if}
  </div>
  <div class="flex h-8 shrink-0 items-center gap-1" contenteditable="false" data-rei-copy-ignore>
    {#if phase === "writing"}
      <span
        class="agent-prompt-writing pe-2 text-[13px] leading-5 text-muted-foreground"
        role="status"
        in:fade={swap}
        {@attach syncShimmerPhase}
        {@attach markOffscreen}
      >
        {writing}
      </span>
    {:else if phase === "failed"}
      <span class="text-[13px] leading-5 text-muted-foreground" role="status" in:fade={swap}>
        {m.editor_stories_agent_failed()}
      </span>
      {#if retryRunId !== undefined}
        <button
          type="button"
          class="inline-flex h-7 cursor-pointer items-center rounded-md px-2 text-[13px] font-medium text-foreground transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onclick={retry}
          in:fade={swap}
        >
          {m.common_actions_try_again()}
        </button>
      {/if}
    {:else}
      <button
        type="button"
        class={cn(STORY_AGENT_SUBMIT_CLASS, !canSubmit && "invisible")}
        aria-label={agent === undefined
          ? undefined
          : m.editor_stories_agent_prompt_submit({ agent })}
        aria-disabled={empty}
        inert={!(canSubmit && onSubmit)}
        onclick={onSubmit}
        in:fade={swap}
      >
        <ArrowUp class="pointer-events-none size-4" aria-hidden="true" />
      </button>
    {/if}
  </div>
</div>

<style>
  .agent-prompt-writing {
    --_spread: calc(3ch + 40px);
    --_travel: 520px;
    --_fade: hsl(var(--background));
    position: relative;
    display: inline-block;
    overflow: clip;
    white-space: nowrap;
  }

  .agent-prompt-writing::after {
    content: "";
    position: absolute;
    inset-block: 0;
    left: 0;
    width: calc(100% + var(--_travel));
    pointer-events: none;
    background-image: linear-gradient(
      110deg,
      transparent calc(50% - var(--_spread)),
      color-mix(in srgb, var(--_fade) 45%, transparent) calc(50% - var(--_spread) * 0.5),
      color-mix(in srgb, var(--_fade) 85%, transparent) 50%,
      color-mix(in srgb, var(--_fade) 45%, transparent) calc(50% + var(--_spread) * 0.5),
      transparent calc(50% + var(--_spread))
    );
    background-repeat: repeat-x;
    background-size: var(--_travel) 100%;
    animation: tw-shimmer-slide 2s linear var(--shimmer-delay, 0ms) infinite;
  }

  :global([dir="rtl"]) .agent-prompt-writing::after {
    animation-direction: reverse;
  }

  .agent-prompt-writing:global([data-offscreen])::after {
    content: none;
  }

  @media (prefers-reduced-motion: reduce) {
    .agent-prompt-writing::after {
      content: none;
    }
  }
</style>
