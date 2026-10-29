<script module lang="ts">
  const KIND_CLASS =
    "h-7 min-w-0 rounded-md border border-transparent px-1.5 text-[13px] font-medium text-muted-foreground hover:bg-transparent hover:text-foreground focus-visible:ring-offset-0 data-[state=on]:border-border/70 data-[state=on]:bg-background data-[state=on]:text-foreground dark:data-[state=on]:bg-muted-foreground/25";
</script>

<script lang="ts">
  import type { StoryGuidanceKind } from "@reintersect/effect/schema";
  import type { Attachment } from "svelte/attachments";
  import type { StoryGuidanceNewLine } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { STORY_GUIDANCE_KINDS, StoryGuidanceKindSchema } from "@reintersect/effect/schema";
  import { Button, cn, ToggleGroup } from "@reintersect/ui";
  import { Schema, String } from "effect";
  import { untrack } from "svelte";
  import {
    STORY_GUIDANCE_COUNTER_FROM,
    storyGuidanceRemaining,
    storyGuidanceSaveable,
  } from "./storyGuidance";

  interface Props {
    initial: StoryGuidanceNewLine;
    limit: number;
    refused: boolean;
    agent: string;
    onadd: (line: StoryGuidanceNewLine) => void;
    oncancel: () => void;
  }

  const { initial, limit, refused, agent, onadd, oncancel }: Props = $props();

  const counterId = $props.id();

  let kind = $state<StoryGuidanceKind>(untrack(() => initial.kind));
  let draft = $state(untrack(() => initial.text));

  const remaining = $derived(storyGuidanceRemaining({ draft, limit }));
  const saveable = $derived(storyGuidanceSaveable({ draft, limit }));
  const counted = $derived(remaining <= STORY_GUIDANCE_COUNTER_FROM);

  const chooseKind = (value: string) => {
    if (Schema.is(StoryGuidanceKindSchema)(value)) kind = value;
  };

  const submit = (event?: Event) => {
    event?.preventDefault();
    if (!saveable) return;

    onadd({ kind, text: String.trim(draft) });
  };

  const handleKeydown = (event: KeyboardEvent) => {
    if (event.isComposing) return;
    if (event.key === "Enter") submit(event);
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      oncancel();
    }
  };

  const focusOnMount: Attachment<HTMLTextAreaElement> = (node) => {
    const frame = requestAnimationFrame(() => {
      node.focus({ preventScroll: true });
      node.setSelectionRange(node.value.length, node.value.length);
    });

    return () => cancelAnimationFrame(frame);
  };
</script>

<form
  class="flex min-w-0 flex-col gap-2 rounded-lg border border-border/70 p-2"
  onsubmit={submit}
  data-story-guidance-composer=""
>
  <ToggleGroup.Root
    type="single"
    bind:value={() => kind, chooseKind}
    aria-label={m.stories_page_guidance_kind_label()}
    class="grid w-full grid-cols-3 gap-0.5 rounded-lg bg-muted/[0.72] p-0.5"
  >
    {#each STORY_GUIDANCE_KINDS as option (option)}
      <ToggleGroup.Item value={option} class={KIND_CLASS}>
        <span class="truncate">{m.stories_page_guidance_kind({ kind: option })}</span>
      </ToggleGroup.Item>
    {/each}
  </ToggleGroup.Root>

  <textarea
    {@attach focusOnMount}
    bind:value={draft}
    rows={2}
    maxlength={Math.max(limit, initial.text.length)}
    placeholder={m.stories_page_guidance_add_placeholder({ agent })}
    aria-label={m.stories_page_guidance_add_label()}
    aria-describedby={counted ? counterId : undefined}
    aria-invalid={remaining < 0}
    enterkeyhint="done"
    class={cn(
      "block min-h-[3.25rem] w-full min-w-0 resize-none rounded-md border border-input bg-background px-2 py-1.5 text-sm leading-5 text-foreground outline-none transition-colors [field-sizing:content] placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:text-base",
      remaining < 0 && "border-destructive",
    )}
    onkeydown={handleKeydown}
  ></textarea>

  {#if refused}
    <p
      class="m-0 text-pretty rounded-md bg-muted/50 px-2 py-1.5 text-[13px] leading-5 text-foreground/80"
      role="alert"
      data-story-guidance-full=""
    >
      {m.stories_page_guidance_full()}
    </p>
  {/if}

  <div class="flex min-w-0 items-center gap-2">
    {#if counted}
      <p
        id={counterId}
        class={cn(
          "m-0 min-w-0 truncate text-[11px] leading-4 tabular-nums",
          remaining < 0 ? "text-destructive" : "text-muted-foreground",
        )}
        aria-live="polite"
      >
        {remaining < 0
          ? m.stories_page_guidance_chars_over({ count: -remaining })
          : m.stories_page_guidance_chars_left({ count: remaining })}
      </p>
    {/if}
    <Button
      variant="ghost"
      class="ms-auto h-7 px-2.5 text-[13px]"
      onclick={oncancel}
      data-story-guidance-cancel=""
    >
      {m.common_actions_cancel()}
    </Button>
    <Button
      type="submit"
      class="h-7 px-2.5 text-[13px]"
      disabled={!saveable}
      data-story-guidance-submit=""
    >
      {m.common_actions_add()}
    </Button>
  </div>
</form>
