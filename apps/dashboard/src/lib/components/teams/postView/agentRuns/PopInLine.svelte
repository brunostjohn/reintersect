<script module lang="ts">
  /** Matches `pop-in` and `pop-out` in the Tailwind theme's stylesheet. */
  export const POP_IN_DURATION_MS = 360;

  export const POP_IN_STAGGER_MS = 24;

  export const POP_OUT_DURATION_MS = 120;
</script>

<script lang="ts">
  import { cn, Shimmer } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { MediaQuery } from "svelte/reactivity";

  /** Caps the cascade so a long sentence still lands in about a second. */
  const POP_IN_MAX_STAGGER_STEPS = 6;

  const WORD_WITH_TRAILING_SPACE = /\S+\s*/gu;

  const splitWords = (value: string) => value.match(WORD_WITH_TRAILING_SPACE) ?? [];

  interface Props {
    text: string;
    /** Identity of what the line is saying. A live duration inside `text` must stay out of it. */
    changeKey: string;
    shimmer?: boolean;
    class?: string;
  }

  const { text, changeKey, shimmer = false, class: className }: Props = $props();

  const reducedMotion = new MediaQuery("(prefers-reduced-motion: reduce)");

  let popped = $state(untrack(() => changeKey));
  let shown = $state(untrack(() => text));
  let outgoing = $state<string | undefined>();
  let animating = $state(false);
  let cascadeId = $state(0);

  const words = $derived(splitWords(text));
  const outgoingWords = $derived(outgoing === undefined ? [] : splitWords(outgoing));

  $effect(() => {
    const nextText = text;

    if (reducedMotion.current) {
      shown = nextText;
      popped = changeKey;
      outgoing = undefined;
      animating = false;
      return;
    }

    if (changeKey === untrack(() => popped)) {
      shown = nextText;
      return;
    }

    outgoing = untrack(() => shown);
    shown = nextText;
    popped = changeKey;
    animating = true;
    cascadeId += 1;
  });

  $effect(() => {
    if (cascadeId === 0) return;

    const steps = Math.min(Math.max(untrack(() => words.length) - 1, 0), POP_IN_MAX_STAGGER_STEPS);
    const timer = setTimeout(
      () => {
        animating = false;
        outgoing = undefined;
      },
      POP_OUT_DURATION_MS + POP_IN_DURATION_MS + steps * POP_IN_STAGGER_MS,
    );

    return () => clearTimeout(timer);
  });
</script>

<span
  class={cn(
    "relative block min-w-0 overflow-hidden",
    animating ? "whitespace-nowrap" : "truncate",
    className,
  )}
>
  {#if animating}
    {#if outgoing !== undefined}
      <span class="pop-out absolute inset-0 whitespace-nowrap" aria-hidden="true">
        {#each outgoingWords as word, index (index)}
          <span style="--i:{Math.min(index, POP_IN_MAX_STAGGER_STEPS)}">{word}</span>
        {/each}
      </span>
    {/if}

    {#key popped}
      <span class="pop-in" aria-hidden="true">
        {#each words as word, index (index)}
          <span style="--i:{Math.min(index, POP_IN_MAX_STAGGER_STEPS)}">{word}</span>
        {/each}
      </span>
    {/key}

    <span class="sr-only">{text}</span>
  {:else}
    <Shimmer as="span" active={shimmer} phase="mount" class="block truncate">{text}</Shimmer>
  {/if}
</span>
