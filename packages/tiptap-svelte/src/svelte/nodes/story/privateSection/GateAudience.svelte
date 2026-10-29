<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { ReactiveQuery } from "#svelte/adapters/reactiveQuery.ts";
  import type { StoryGateLabel } from "#svelte/nodes/story/types.ts";
  import Eye from "@lucide/svelte/icons/eye";
  import { m } from "@reintersect/copy/messages";
  import Button from "@reintersect/ui/components/Button";
  import FacehashAvatar from "@reintersect/ui/components/FacehashAvatar";
  import Skeleton from "@reintersect/ui/components/Skeleton";
  import { COMPACT_MENU_ITEM_CLASS } from "@reintersect/ui/menuAppearance";
  import { cn } from "@reintersect/ui/utils";
  import { Array } from "effect";
  import { hasQueryData } from "#svelte/adapters/reactiveQuery.ts";
  import {
    STORY_GATE_PEOPLE_LIMIT,
    STORY_POPOVER_HEADING_CLASS,
    STORY_POPOVER_SEPARATOR_CLASS,
  } from "#svelte/nodes/story/visual.ts";

  interface Props {
    query: ReactiveQuery<StoryGateLabel>;
    onWiden?: () => void;
  }

  const { query, onWiden }: Props = $props();

  const id = $props.id();

  let confirming = $state(false);

  const gateLabel = $derived(hasQueryData(query) ? query.current : undefined);
  const people = $derived(Array.take(gateLabel?.people ?? [], STORY_GATE_PEOPLE_LIMIT));
  const hiddenCount = $derived(Math.max(0, (gateLabel?.peopleCount ?? 0) - people.length));
  const headingId = $derived(`${id}-heading`);

  const focusConfirm: Attachment<HTMLElement> = (element) => {
    element.querySelector<HTMLButtonElement>("[data-story-widen-confirm]")?.focus();
  };
</script>

{#if confirming && onWiden}
  <div class="flex flex-col gap-3 p-2" {@attach focusConfirm}>
    <p class="m-0 text-pretty text-[13px] leading-5 text-primary">
      {m.editor_stories_gate_widen_confirm_description()}
    </p>
    <div class="flex items-center justify-end gap-1.5">
      <Button
        variant="ghost"
        size="sm"
        class="h-7 px-2.5 text-xs"
        onclick={() => (confirming = false)}
      >
        {m.common_actions_cancel()}
      </Button>
      <Button
        variant="secondary"
        size="sm"
        class="h-7 px-2.5 text-xs"
        data-story-widen-confirm=""
        onclick={onWiden}
      >
        {m.editor_stories_gate_widen_confirm()}
      </Button>
    </div>
  </div>
{:else}
  <p id={headingId} class={STORY_POPOVER_HEADING_CLASS}>{m.editor_stories_gate_audience_title()}</p>
  {#if query.status === "loading"}
    <div class="flex flex-col gap-0.5 px-1 pb-1" aria-hidden="true">
      {#each [0, 1, 2] as row (row)}
        <div class="flex h-7 items-center gap-2 px-1">
          <Skeleton class="size-5 shrink-0 rounded-full" />
          <Skeleton class="h-2.5 w-24 rounded-sm" />
        </div>
      {/each}
    </div>
  {:else if query.status === "error"}
    <p class="m-0 px-2 pb-1.5 text-[13px] leading-5 text-muted-foreground">
      {m.editor_stories_gate_audience_failed()}
    </p>
  {:else if gateLabel}
    <ul class="m-0 flex list-none flex-col gap-0.5 p-0 px-1 pb-1" aria-labelledby={headingId}>
      {#each people as person (person.id)}
        <li class="flex h-7 min-w-0 items-center gap-2 px-1 text-[13px] text-primary">
          <FacehashAvatar
            id={person.id}
            name={person.name}
            imageUrl={person.imageUrl}
            sizes="20px"
            class="size-5 shrink-0"
          />
          <span class="min-w-0 truncate">{person.name}</span>
        </li>
      {/each}
    </ul>
    {#if hiddenCount > 0}
      <p class="m-0 px-2 pb-1.5 text-xs tabular-nums text-muted-foreground">
        {m.editor_stories_gate_audience_more({ count: hiddenCount })}
      </p>
    {/if}
  {/if}
  {#if onWiden}
    <div class={STORY_POPOVER_SEPARATOR_CLASS} role="none"></div>
    <button
      type="button"
      class={cn(
        COMPACT_MENU_ITEM_CLASS,
        "w-full cursor-pointer gap-2 text-left hover:bg-muted/50 focus-visible:bg-muted/50",
      )}
      onclick={() => (confirming = true)}
    >
      <Eye aria-hidden="true" />
      {m.editor_stories_gate_widen()}
    </button>
  {/if}
{/if}
