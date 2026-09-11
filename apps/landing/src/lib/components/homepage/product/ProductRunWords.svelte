<script lang="ts">
  import {
    AGENT_STATUS_OUTGOING_FADE_MS,
    AGENT_STATUS_OUTGOING_STAGGER_MS,
    AGENT_STATUS_REVEAL_MS,
    AGENT_STATUS_WORD_CAP,
    AGENT_STATUS_WORD_FADE_MS,
    AGENT_STATUS_WORD_STAGGER_MS,
  } from "./entrance";

  interface Props {
    text: string;
    direction: "incoming" | "outgoing" | "hidden";
    progress: number;
    shimmer?: boolean;
  }

  const { text, direction, progress, shimmer = false }: Props = $props();

  const ease = (fraction: number, incoming: boolean) => {
    const first = incoming ? [0.34, 1.45] : [0.42, 0];
    const second = incoming ? [0.64, 1] : [1, 1];
    const parameter = Array.from({ length: 7 }).reduce<number>((value) => {
      const x =
        3 * (1 - value) ** 2 * value * first[0] +
        3 * (1 - value) * value ** 2 * second[0] +
        value ** 3;
      const slope =
        3 * (1 - value) ** 2 * first[0] +
        6 * (1 - value) * value * (second[0] - first[0]) +
        3 * value ** 2 * (1 - second[0]);

      return Math.max(0, Math.min(1, value - (x - fraction) / Math.max(slope, 0.0001)));
    }, fraction);

    return (
      3 * (1 - parameter) ** 2 * parameter * first[1] +
      3 * (1 - parameter) * parameter ** 2 * second[1] +
      parameter ** 3
    );
  };
  const words = $derived(
    (text.match(/\S+\s*/gu) ?? []).map((word, index) => {
      const incoming = direction === "incoming";
      const staggerMs = incoming ? AGENT_STATUS_WORD_STAGGER_MS : AGENT_STATUS_OUTGOING_STAGGER_MS;
      const fadeMs = incoming ? AGENT_STATUS_WORD_FADE_MS : AGENT_STATUS_OUTGOING_FADE_MS;
      const elapsed =
        progress * AGENT_STATUS_REVEAL_MS - Math.min(index, AGENT_STATUS_WORD_CAP) * staggerMs;
      const fraction = Math.max(0, Math.min(1, elapsed / fadeMs));
      const value = ease(fraction, incoming);
      const distance = incoming ? 1 - value : -value;
      const opacity = incoming ? value : 1 - value;

      return {
        word,
        distance: distance * 6,
        opacity: Math.max(0, Math.min(1, opacity)),
        blur: Math.abs(distance) * 2,
      };
    }),
  );
</script>

<span class="demo-run-word-line" style:opacity={direction === "hidden" ? 0 : 1} aria-hidden="true">
  {#if shimmer && direction === "incoming" && progress >= 1}
    <span class="shimmer">{text}</span>
  {:else}
    {#each words as item, index (index)}
      <span
        class="demo-run-word"
        style:transform={`translateY(${item.distance}px)`}
        style:opacity={item.opacity}
        style:filter={`blur(${item.blur}px)`}
        >{item.word}</span
      >
    {/each}
  {/if}
</span>
