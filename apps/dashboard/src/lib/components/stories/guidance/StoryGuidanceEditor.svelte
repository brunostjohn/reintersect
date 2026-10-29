<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { String } from "effect";
  import { untrack } from "svelte";
  import {
    STORY_GUIDANCE_COUNTER_FROM,
    storyGuidanceRemaining,
    storyGuidanceSaveable,
  } from "./storyGuidance";

  interface Props {
    text: string;
    limit: number;
    onsave: (text: string) => void;
    oncancel: () => void;
  }

  const { text, limit, onsave, oncancel }: Props = $props();

  const counterId = $props.id();

  let draft = $state(untrack(() => text));

  const remaining = $derived(storyGuidanceRemaining({ draft, limit }));
  const saveable = $derived(storyGuidanceSaveable({ draft, limit }));
  const counted = $derived(remaining <= STORY_GUIDANCE_COUNTER_FROM);
  const outcome = { settled: false };

  const commit = () => {
    if (outcome.settled || !saveable) return;

    outcome.settled = true;

    const next = String.trim(draft);

    if (next === String.trim(text)) oncancel();
    else onsave(next);
  };

  const cancel = () => {
    if (outcome.settled) return;

    outcome.settled = true;
    oncancel();
  };

  const handleKeydown = (event: KeyboardEvent) => {
    if (event.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      commit();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      cancel();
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

<div class="flex min-w-0 flex-col gap-1" data-story-guidance-editor="">
  <textarea
    {@attach focusOnMount}
    bind:value={draft}
    rows={2}
    maxlength={Math.max(limit, text.length)}
    aria-label={m.stories_page_guidance_edit_label()}
    aria-describedby={counted ? counterId : undefined}
    aria-invalid={remaining < 0}
    enterkeyhint="done"
    class={cn(
      "-mx-1.5 -my-0.5 block min-h-[3.25rem] w-[calc(100%+0.75rem)] min-w-0 resize-none rounded-md border border-input bg-background px-1.5 py-0.5 text-sm leading-5 text-foreground outline-none transition-colors [field-sizing:content] placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:text-base",
      remaining < 0 && "border-destructive",
    )}
    onblur={commit}
    onkeydown={handleKeydown}
  ></textarea>

  <p
    id={counterId}
    class={cn(
      "m-0 min-h-4 text-[11px] leading-4 tabular-nums",
      remaining < 0 ? "text-destructive" : "text-muted-foreground",
    )}
    aria-live="polite"
  >
    {#if counted}
      {remaining < 0
        ? m.stories_page_guidance_chars_over({ count: -remaining })
        : m.stories_page_guidance_chars_left({ count: remaining })}
    {/if}
  </p>
</div>
