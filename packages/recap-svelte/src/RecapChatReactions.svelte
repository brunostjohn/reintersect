<script lang="ts">
  import type { RecapChatReaction } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { decodeReactionKey } from "@reintersect/effect/schema/reactionKey";
  import { useOptionalCustomEmojiAdapter } from "@reintersect/tiptap-svelte/customEmojiAdapter";
  import { CustomEmojiImage } from "@reintersect/ui/customEmojiImage";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    reactions: readonly RecapChatReaction[];
    class?: string;
  }

  const { reactions, class: className }: Props = $props();

  const customEmojiAdapter = useOptionalCustomEmojiAdapter();

  const chips = $derived(
    reactions.map((reaction) => {
      const key = decodeReactionKey(reaction.emoji);
      const custom =
        key._tag === "custom" ? customEmojiAdapter?.byId(key.customEmojiId) : undefined;
      const unavailable = key._tag === "custom" && custom === undefined;
      const label = custom ? `:${custom.name}:` : reaction.emoji;

      return {
        ...reaction,
        custom,
        unavailable,
        label: unavailable ? m.calls_panel_chat_reaction_unavailable() : label,
      };
    }),
  );
</script>

{#if chips.length > 0}
  <ul
    aria-label={m.calls_panel_chat_reactions_label()}
    class={cn("flex flex-wrap gap-1", className)}
  >
    {#each chips as chip (chip.emoji)}
      <li>
        <span
          aria-label={m.calls_panel_chat_reaction_label({
            emoji: chip.label,
            reacted: m.calls_panel_chat_reaction_count({ count: chip.count }),
          })}
          role="img"
          class="recap-reaction relative inline-flex h-6 items-center rounded-full px-2 text-[11px] font-medium tabular-nums"
        >
          <span class="recap-reaction-glass" aria-hidden="true"></span>
          <span class="relative flex items-center gap-1">
            {#if chip.custom}
              <span class="flex size-4 items-center justify-center">
                <CustomEmojiImage
                  src={chip.custom.src}
                  srcset={chip.custom.srcset}
                  sizes="16px"
                  name={chip.custom.name}
                  style="--emoji-size: 16px"
                  muted={chip.custom.deletedAt !== null}
                />
              </span>
            {:else if chip.unavailable}
              <span class="font-mono text-[11px] leading-none text-muted-foreground">:?:</span>
            {:else}
              <span class="text-[13px] leading-none">{chip.emoji}</span>
            {/if}
            <span class="min-w-[1ch] text-center leading-none text-foreground">{chip.count}</span>
          </span>
        </span>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .recap-reaction {
    --glass-shadow: hsl(var(--foreground) / 0.05);
  }

  :global(.dark) .recap-reaction {
    --glass-shadow: hsl(0 0% 0% / 0.28);
  }

  .recap-reaction-glass {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
    border-radius: inherit;
    background: linear-gradient(to bottom, hsl(var(--background) / 0.6), hsl(var(--muted) / 0.16));
    box-shadow: 0 1px 2px var(--glass-shadow);
    backdrop-filter: blur(8px) saturate(1.2);
  }

  :global(.dark) .recap-reaction-glass {
    background: linear-gradient(
      to bottom,
      hsl(var(--foreground) / 0.09),
      hsl(var(--foreground) / 0.035)
    );
  }
</style>
