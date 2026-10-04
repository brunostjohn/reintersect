<script lang="ts">
  import type { ViewCallPerson } from "./types";
  import FacehashAvatar from "@reintersect/ui/components/FacehashAvatar";
  import { cn } from "@reintersect/ui/utils";
  import ViewerAvatar from "./ViewerAvatar.svelte";
  import ViewerFaceStack from "./ViewerFaceStack.svelte";

  interface Props {
    people: ReadonlyArray<ViewCallPerson>;
    size?: "md" | "sm";
    dimmed?: boolean;
  }

  const { people, size = "md", dimmed = false }: Props = $props();

  const FACE_LIMIT = 3;

  const dimClass = $derived(
    dimmed ? "brightness-110 saturate-50 dark:brightness-[0.6]" : undefined,
  );
</script>

<ViewerFaceStack
  faces={people}
  keyOf={({ key }) => key}
  {size}
  limit={FACE_LIMIT}
  showOverflow={size === "md"}
>
  {#snippet face(person, slot)}
    {#if person.kind === "actor"}
      <ViewerAvatar author={person.actor} sizes={slot.sizes} class={cn(slot.class, dimClass)} />
    {:else}
      <FacehashAvatar
        id={person.key}
        name={person.name}
        sizes={slot.sizes}
        class={cn(slot.class, dimClass)}
      />
    {/if}
  {/snippet}
</ViewerFaceStack>
