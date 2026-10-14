<script module lang="ts">
  export const PRESENCE_CUTOUT_CLASS =
    "[&:has(~[data-presence-dot])]:[mask-image:radial-gradient(circle_closest-side_at_calc(85%_-_0.7_*_var(--avatar-ring-width))_calc(85%_-_0.7_*_var(--avatar-ring-width)),transparent_max(4px,100%_-_var(--avatar-ring-width)),#000_calc(max(4px,100%_-_var(--avatar-ring-width))_+_0.5px))]";
</script>

<script lang="ts">
  import { usePresence } from "./context";
  import { PRESENCE_CHOICE_LABELS } from "./memberStatus";
  import PresenceGlyph from "./PresenceGlyph.svelte";

  interface Props {
    memberId: string;
  }

  const { memberId }: Props = $props();

  const presence = usePresence();
  const memberPresence = $derived(presence?.presenceOf(memberId) ?? "offline");
</script>

{#if memberPresence !== "offline"}
  <span
    role="img"
    aria-label={PRESENCE_CHOICE_LABELS[memberPresence]}
    data-presence-dot=""
    data-presence={memberPresence}
    class="pointer-events-none absolute left-[calc(85%_-_max(4px,15%)_+_max(1.5px,3.5%))] top-[calc(85%_-_max(4px,15%)_+_max(1.5px,3.5%))] flex size-[calc(2_*_max(4px,15%)_-_2_*_max(1.5px,3.5%))]"
  >
    <PresenceGlyph presence={memberPresence} class="!size-full" />
  </span>
{/if}
