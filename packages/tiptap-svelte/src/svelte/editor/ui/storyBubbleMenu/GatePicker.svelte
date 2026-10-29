<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { StoryGateChoice } from "#svelte/nodes/story/types.ts";
  import Lock from "@lucide/svelte/icons/lock";
  import Search from "@lucide/svelte/icons/search";
  import { m } from "@reintersect/copy/messages";
  import Skeleton from "@reintersect/ui/components/Skeleton";
  import { COMPACT_MENU_ITEM_CLASS } from "@reintersect/ui/menuAppearance";
  import { cn } from "@reintersect/ui/utils";
  import { Array, Option } from "effect";
  import { Debounced } from "runed";
  import { hasQueryData, settledQuery } from "#svelte/adapters/reactiveQuery.ts";
  import { useStoryEditorAdapter } from "#svelte/nodes/story/adapter.ts";
  import { storyGateChipText } from "#svelte/nodes/story/gateCopy.ts";
  import {
    STORY_BUBBLE_SURFACE_CLASS,
    STORY_GATE_CHOICE_LIMIT,
    STORY_POPOVER_HEADING_CLASS,
    STORY_POPOVER_SEPARATOR_CLASS,
  } from "#svelte/nodes/story/visual.ts";

  const SEARCH_DELAY_MS = 150;

  interface Props {
    onPick: (choice: StoryGateChoice) => void;
    onCancel: () => void;
  }

  const { onPick, onCancel }: Props = $props();

  let query = $state("");

  const search = new Debounced(() => query.trim(), SEARCH_DELAY_MS);

  const adapter = useStoryEditorAdapter();
  const choices =
    adapter?.useGateChoices?.(() => search.current) ??
    settledQuery<ReadonlyArray<StoryGateChoice>>();

  const visible = $derived(
    Array.take(hasQueryData(choices) ? (choices.current ?? []) : [], STORY_GATE_CHOICE_LIMIT),
  );

  const focusInput: Attachment<HTMLInputElement> = (input) => {
    input.focus();
  };

  const handleKeydown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
      return;
    }

    if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;

    event.preventDefault();

    const first = Array.head(visible);

    if (Option.isSome(first)) onPick(first.value);
  };

  const pickerKeys: Attachment<HTMLElement> = (element) => {
    element.addEventListener("keydown", handleKeydown);

    return () => element.removeEventListener("keydown", handleKeydown);
  };
</script>

<div
  class={cn(STORY_BUBBLE_SURFACE_CLASS, "w-72 max-w-[calc(100vw-2rem)] flex-col p-1")}
  data-story-gate-picker=""
  {@attach pickerKeys}
>
  <p class={STORY_POPOVER_HEADING_CLASS}>{m.editor_stories_private_title()}</p>
  <div class="flex h-8 items-center gap-2 px-2">
    <Search
      class="pointer-events-none size-3.5 shrink-0 text-muted-foreground"
      aria-hidden="true"
    />
    <input
      bind:value={query}
      type="text"
      autocomplete="off"
      aria-label={m.editor_stories_private_search_label()}
      placeholder={m.editor_stories_private_search_placeholder()}
      class="h-8 min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground"
      {@attach focusInput}
    >
  </div>
  <div class={STORY_POPOVER_SEPARATOR_CLASS} role="none"></div>
  {#if choices.status === "error"}
    <p class="m-0 px-2 pb-1.5 pt-0.5 text-[13px] leading-5 text-muted-foreground">
      {m.editor_stories_private_failed()}
    </p>
  {:else if choices.status === "loading"}
    <div class="flex flex-col gap-0.5" aria-hidden="true">
      {#each [0, 1, 2] as row (row)}
        <div class="flex h-7 items-center gap-2 px-2">
          <Skeleton class="size-3.5 shrink-0 rounded-sm" />
          <Skeleton class="h-2.5 w-32 rounded-sm" />
        </div>
      {/each}
    </div>
  {:else if visible.length === 0}
    <p class="m-0 px-2 pb-1.5 pt-0.5 text-[13px] leading-5 text-muted-foreground">
      {m.editor_stories_private_empty()}
    </p>
  {:else}
    <ul class="m-0 flex list-none flex-col gap-0.5 p-0">
      {#each visible as choice (choice.gate)}
        <li>
          <button
            type="button"
            class={cn(
              COMPACT_MENU_ITEM_CLASS,
              "w-full cursor-pointer gap-2 text-left hover:bg-muted/50 focus-visible:bg-muted/50",
            )}
            onclick={() => onPick(choice)}
          >
            <Lock aria-hidden="true" />
            <span class="min-w-0 truncate">{storyGateChipText(choice.label)}</span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</div>
