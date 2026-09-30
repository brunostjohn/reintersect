<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { decodeReactionKey } from "@reintersect/effect/schema";
  import { useOptionalCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { CustomEmojiImage } from "@reintersect/ui/customEmojiImage";
  import { Match } from "effect";
  import { useDebounce } from "runed";
  import { fly } from "svelte/transition";
  import { useReactionColour } from "$lib/hooks";

  interface Props {
    emoji: string;
    count: number;
    mine: boolean;
    onToggle?: (emoji: string) => void;
  }

  const { emoji, count, mine, onToggle }: Props = $props();

  const customEmojiAdapter = useOptionalCustomEmojiAdapter();
  const colour = useReactionColour(() => ({ key: emoji }));

  const reactionKey = $derived(decodeReactionKey(emoji));
  const customRecord = $derived(
    Match.value(reactionKey).pipe(
      Match.tag("unicode", () => undefined),
      Match.tag("custom", ({ customEmojiId }) => customEmojiAdapter?.byId(customEmojiId)),
      Match.exhaustive,
    ),
  );
  const label = $derived.by(() => {
    if (customRecord) return `:${customRecord.name}:`;

    return reactionKey._tag === "custom" ? m.calls_panel_chat_reaction_unavailable() : emoji;
  });
  const reacted = $derived(m.calls_panel_chat_reaction_count({ count }));

  let toggled = $state(false);
  const settleToggle = useDebounce(() => {
    toggled = false;
  }, 50);

  const toggle = () => {
    toggled = true;
    onToggle?.(emoji);
    settleToggle();
  };
</script>

{#snippet content()}
  <span class="call-reaction-glass" aria-hidden="true">
    <span class="call-reaction-tint" style={colour.backgroundStyle}></span>
  </span>
  <span class="relative flex items-center gap-1">
    {#if customRecord}
      <span class="flex size-4 items-center justify-center">
        <CustomEmojiImage
          src={customRecord.src}
          srcset={customRecord.srcset}
          sizes="16px"
          name={customRecord.name}
          style="--emoji-size: 16px"
          muted={customRecord.deletedAt !== null}
        />
      </span>
    {:else if reactionKey._tag === "custom"}
      <span class="font-mono text-[11px] leading-none text-muted-foreground">:?:</span>
    {:else}
      <span class="text-[13px] leading-none">{emoji}</span>
    {/if}
    <span class="relative">
      <span class="block min-w-[1ch] text-center leading-none text-transparent" aria-hidden="true">
        {count}
      </span>
      {#key count}
        <span
          class="absolute inset-0 min-w-[1ch] text-center leading-none text-foreground"
          transition:fly={{ y: toggled ? 0 : 10, duration: toggled ? 0 : 100 }}
        >
          {count}
        </span>
      {/key}
    </span>
  </span>
{/snippet}

{#if onToggle}
  <button
    type="button"
    aria-pressed={mine}
    aria-label={mine
      ? m.calls_panel_chat_reaction_remove({ emoji: label, reacted })
      : m.calls_panel_chat_reaction_add({ emoji: label, reacted })}
    data-mine={mine || undefined}
    style:--emoji-edge={colour.edgeColour}
    class="call-reaction relative inline-flex h-6 select-none items-center rounded-full px-2 text-[11px] font-medium tabular-nums"
    onclick={toggle}
  >
    {@render content()}
  </button>
{:else}
  <span
    aria-label={m.calls_panel_chat_reaction_label({ emoji: label, reacted })}
    role="img"
    style:--emoji-edge={colour.edgeColour}
    class="call-reaction relative inline-flex h-6 items-center rounded-full px-2 text-[11px] font-medium tabular-nums"
  >
    {@render content()}
  </span>
{/if}

<style>
  .call-reaction {
    --glass-edge: hsl(var(--foreground) / 0.09);
    --glass-ring-width: 0px;
    --glass-shadow: hsl(var(--foreground) / 0.05);
    --glass-tint-opacity: 0.2;
    -webkit-tap-highlight-color: transparent;
  }

  :global(.dark) .call-reaction {
    --glass-edge: hsl(0 0% 100% / 0.06);
    --glass-shadow: hsl(0 0% 0% / 0.28);
    --glass-tint-opacity: 0.175;
  }

  .call-reaction-glass {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
    border-radius: inherit;
    background: linear-gradient(to bottom, hsl(var(--background) / 0.6), hsl(var(--muted) / 0.16));
    box-shadow:
      0 0 0 var(--glass-ring-width) var(--glass-edge),
      0 1px 2px var(--glass-shadow);
    backdrop-filter: blur(8px) saturate(1.2);
    transition: box-shadow 150ms ease-out;
  }

  :global(.dark) .call-reaction-glass {
    background: linear-gradient(
      to bottom,
      hsl(var(--foreground) / 0.09),
      hsl(var(--foreground) / 0.035)
    );
  }

  .call-reaction-tint {
    position: absolute;
    inset: 0;
    opacity: var(--glass-tint-opacity);
    transition: opacity 150ms ease-out;
  }

  .call-reaction[data-mine] {
    --glass-tint-opacity: 0.4;
    --glass-edge: color-mix(
      in srgb,
      var(--emoji-edge, hsl(var(--foreground) / 0.5)) 75%,
      hsl(var(--background))
    );
    --glass-ring-width: 1.5px;
  }

  :global(.dark) .call-reaction[data-mine] {
    --glass-tint-opacity: 0.3;
    --glass-edge: color-mix(
      in srgb,
      var(--emoji-edge, hsl(var(--foreground) / 0.5)) 70%,
      hsl(var(--foreground) / 0.5)
    );
  }

  button.call-reaction:focus-visible {
    outline: 2px solid hsl(var(--ring));
    outline-offset: 0;
  }

  @media (hover: hover) and (pointer: fine) {
    button.call-reaction:hover {
      --glass-tint-opacity: 0.3;
    }

    button.call-reaction[data-mine]:hover {
      --glass-tint-opacity: 0.5;
    }

    :global(.dark) button.call-reaction:hover {
      --glass-tint-opacity: 0.25;
    }

    :global(.dark) button.call-reaction[data-mine]:hover {
      --glass-tint-opacity: 0.375;
    }
  }

  button.call-reaction:active .call-reaction-glass {
    box-shadow: 0 0 0 var(--glass-ring-width) var(--glass-edge);
  }

  @media (prefers-reduced-motion: reduce) {
    .call-reaction-glass,
    .call-reaction-tint {
      transition: none;
    }
  }
</style>
