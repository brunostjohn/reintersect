<script lang="ts">
  import type { ViewerReactionColour, ViewReaction } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { decodeReactionKey } from "@reintersect/effect/schema/reactionKey";
  import { useOptionalCustomEmojiAdapter } from "@reintersect/tiptap-svelte/customEmojiAdapter";
  import * as Tooltip from "@reintersect/ui/components/Tooltip";
  import { CustomEmojiImage } from "@reintersect/ui/customEmojiImage";
  import { cn } from "@reintersect/ui/utils";
  import { Match } from "effect";
  import ViewerReactionTint from "#ViewerReactionTint.svelte";
  import { reactionRemainder } from "./viewerReactions";

  interface Props {
    reaction: ViewReaction;
    interactive?: boolean;
    compact?: boolean;
  }

  const { reaction, interactive = true, compact = false }: Props = $props();

  const customEmoji = useOptionalCustomEmojiAdapter();

  const reactionKey = $derived(decodeReactionKey(reaction.emoji));
  const customRecord = $derived(
    Match.value(reactionKey).pipe(
      Match.tag("unicode", () => undefined),
      Match.tag("custom", ({ customEmojiId }) => customEmoji?.byId(customEmojiId)),
      Match.exhaustive,
    ),
  );
  const colour = $derived(
    Match.value(reactionKey).pipe(
      Match.withReturnType<ViewerReactionColour>(),
      Match.tag("unicode", ({ emoji }) => ({ _tag: "unicode", emoji })),
      Match.tag("custom", () => ({ _tag: "custom", colourMap: customRecord?.colourMap ?? null })),
      Match.exhaustive,
    ),
  );
  const label = $derived.by(() => {
    if (customRecord) return `:${customRecord.name}:`;

    return reactionKey._tag === "custom"
      ? m.composer_reaction_unavailable_custom_emoji()
      : reaction.emoji;
  });
  const accessibleLabel = $derived(
    m.connect_viewer_reaction_label({ emoji: label, count: reaction.count }),
  );
  const remainder = $derived(reactionRemainder(reaction));
  const chipClass = $derived(
    cn(
      "viewer-reaction relative m-[3px] flex select-none items-center justify-center rounded-full",
      compact ? "min-h-6" : "min-h-7",
      compact && interactive && "viewer-reaction-touch-target",
    ),
  );
</script>

{#snippet face()}
  <ViewerReactionTint {colour} />
  <span
    class={cn(
      "relative flex items-center gap-1.5",
      compact ? "px-2 py-[3px]" : "px-2.5 py-1.5",
    )}
    aria-hidden="true"
  >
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
      <span class="font-mono text-xs text-muted-foreground">:?:</span>
    {:else}
      <span class="text-sm leading-none">{reaction.emoji}</span>
    {/if}
    <span class="min-w-[1ch] text-center text-xs font-medium leading-none tabular-nums">
      {reaction.count}
    </span>
  </span>
{/snippet}

{#if interactive}
  <Tooltip.Root delayDuration={700}>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        <button
          {...props}
          type="button"
          class={cn(chipClass, "cursor-default")}
          aria-label={accessibleLabel}
          data-testid="connect-viewer-reaction"
        >
          {@render face()}
        </button>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content>
      <div class="flex flex-col gap-1" data-testid="connect-viewer-reaction-names">
        {#if customRecord}
          <p class="font-mono text-xs text-muted-foreground">{label}</p>
        {/if}
        {#if reaction.names.length === 0}
          <p class="text-sm">{m.connect_viewer_reaction_people({ count: reaction.count })}</p>
        {:else}
          {#each reaction.names as name, index (index)}
            <p class="text-sm">{name}</p>
          {/each}
          {#if remainder > 0}
            <p class="text-sm text-muted-foreground">
              {m.connect_viewer_reaction_more({ count: remainder })}
            </p>
          {/if}
        {/if}
      </div>
    </Tooltip.Content>
  </Tooltip.Root>
{:else}
  <span
    class={chipClass}
    role="img"
    aria-label={accessibleLabel}
    data-testid="connect-viewer-reaction"
  >
    {@render face()}
  </span>
{/if}

<style>
  .viewer-reaction {
    --glass-ring-width: 1.5px;
    --glass-shadow: hsl(var(--foreground) / 0.05);
    --glass-tint-opacity: 0.4;
    -webkit-tap-highlight-color: transparent;
  }

  :global(.dark) .viewer-reaction {
    --glass-shadow: hsl(0 0% 0% / 0.28);
    --glass-tint-opacity: 0.3;
  }

  .viewer-reaction :global(.viewer-reaction-glass) {
    --glass-edge: color-mix(
      in srgb,
      var(--emoji-edge, hsl(var(--foreground) / 0.5)) 75%,
      hsl(var(--background))
    );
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
  }

  :global(.dark) .viewer-reaction :global(.viewer-reaction-glass) {
    --glass-edge: color-mix(
      in srgb,
      var(--emoji-edge, hsl(var(--foreground) / 0.5)) 70%,
      hsl(var(--foreground) / 0.5)
    );
    background: linear-gradient(
      to bottom,
      hsl(var(--foreground) / 0.09),
      hsl(var(--foreground) / 0.035)
    );
  }

  .viewer-reaction :global(.viewer-reaction-tint) {
    position: absolute;
    inset: 0;
    opacity: var(--glass-tint-opacity);
  }

  .viewer-reaction:focus-visible {
    outline: 2px solid hsl(var(--ring));
    outline-offset: 0;
  }

  @media (pointer: coarse) {
    .viewer-reaction-touch-target {
      min-height: 44px;
      min-width: 44px;
      margin-block: 0;
    }

    .viewer-reaction-touch-target :global(.viewer-reaction-glass) {
      inset-block: 8px;
    }
  }
</style>
