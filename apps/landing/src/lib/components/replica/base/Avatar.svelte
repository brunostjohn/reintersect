<script module lang="ts">
  const RING = "[--avatar-ring:rgb(255_255_255/0.15)]";

  const ZOOM_HEADROOM = 2;

  const PRESENCE_CUTOUT =
    "[mask-image:radial-gradient(circle_closest-side_at_calc(85%_-_0.7_*_var(--avatar-ring-width))_calc(85%_-_0.7_*_var(--avatar-ring-width)),transparent_max(4px,100%_-_var(--avatar-ring-width)),#000_calc(max(4px,100%_-_var(--avatar-ring-width))_+_0.5px))]";
</script>

<script lang="ts">
  import type { StoryPerson, StoryPresence } from "$lib/story/types";
  import { Facehash } from "@reintersect/facehash";
  import PresenceDot from "./PresenceDot.svelte";

  interface Props {
    person: StoryPerson;
    size: number;
    presence?: StoryPresence;
    class?: string;
  }

  const { person, size, presence, class: className }: Props = $props();

  const initials = $derived(
    person.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase(),
  );
</script>

{#snippet face()}
  {#if person.avatar}
    <enhanced:img
      src={person.avatar}
      sizes="{size * ZOOM_HEADROOM}px"
      alt=""
      draggable="false"
      class="aspect-square size-full object-cover"
    />
  {:else}
    <span class="flex size-full items-center justify-center bg-transparent" data-avatar-fallback="">
      <Facehash id={person.id} {initials} intensity3d="medium" size="100%" />
    </span>
  {/if}
{/snippet}

{#if presence}
  <span
    class={["relative flex shrink-0 select-none rounded-full", RING, className]}
    style:width="{size}px"
    style:height="{size}px"
    data-replica-avatar={person.id}
  >
    <span
      class={[
        "absolute inset-[calc(-1*var(--avatar-ring-width))] flex rounded-[inherit] border-[length:var(--avatar-ring-width)] border-[color:var(--avatar-ring)] [--avatar-ring-width:1px]",
        PRESENCE_CUTOUT,
      ]}
      data-avatar-frame=""
    >
      <span class="relative flex size-full overflow-hidden rounded-[inherit]"
        >{@render face()}</span
      >
    </span>
    <PresenceDot {presence} />
  </span>
{:else}
  <span
    class={[
      "relative flex shrink-0 select-none overflow-hidden rounded-full ring-1 ring-[color:var(--avatar-ring)]",
      RING,
      className,
    ]}
    style:width="{size}px"
    style:height="{size}px"
    data-replica-avatar={person.id}
  >
    {@render face()}
  </span>
{/if}
