<script module lang="ts">
  const FACES = 4;
</script>

<script lang="ts">
  import type { StoryPerson } from "$lib/story/types";
  import FaceStack from "$lib/components/replica/base/FaceStack.svelte";

  interface Props {
    people: readonly StoryPerson[];
    class?: string;
  }

  const { people, class: className }: Props = $props();

  const faces = $derived(people.slice(0, FACES));
</script>

{#if people.length > 0}
  <span class={["flex h-7 shrink-0 items-center rounded-full px-1", className]}>
    <FaceStack people={faces} size="sm" />
  </span>
{/if}
