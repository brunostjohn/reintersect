<script module lang="ts">
  type FaceStackSize = "xs" | "sm";

  interface FaceStackStyle {
    readonly face: number;
    readonly overlap: number;
    readonly gap: number;
    readonly stepClass: string;
  }

  const FACE_STACK_STYLE: Record<FaceStackSize, FaceStackStyle> = {
    xs: { face: 16, overlap: 6, gap: 1.5, stepClass: "-ms-1.5" },
    sm: { face: 20, overlap: 8, gap: 2, stepClass: "-ms-2" },
  };

  const coveredMask = ({ face, overlap, gap }: FaceStackStyle) => {
    const radius = face / 2 + gap;

    return `radial-gradient(circle at ${face * 1.5 - overlap}px ${face / 2}px, transparent ${radius}px, #000 ${radius + 0.5}px)`;
  };
</script>

<script lang="ts">
  import type { StoryPerson } from "$lib/story/types";
  import Avatar from "./Avatar.svelte";

  interface Props {
    people: readonly StoryPerson[];
    size?: FaceStackSize;
    class?: string;
  }

  const { people, size = "xs", class: className }: Props = $props();

  const style = $derived(FACE_STACK_STYLE[size]);
  const mask = $derived(coveredMask(style));
</script>

<span class={["isolate flex shrink-0 items-center", className]} data-face-stack={size}>
  {#each people as person, index (person.id)}
    <span
      class={["relative flex shrink-0", index > 0 && style.stepClass]}
      style:z-index={index + 1}
      style:width="{style.face}px"
      style:height="{style.face}px"
    >
      <span
        class="flex size-full [&>*]:ring-0"
        style:mask-image={index < people.length - 1 ? mask : undefined}
        style:mask-composite="intersect"
      >
        <Avatar {person} size={style.face} />
      </span>
    </span>
  {/each}
</span>
