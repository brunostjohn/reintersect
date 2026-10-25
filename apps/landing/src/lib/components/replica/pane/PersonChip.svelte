<script lang="ts">
  import type { StoryPerson } from "$lib/story/types";
  import Avatar from "$lib/components/replica/base/Avatar.svelte";

  interface Props {
    person: StoryPerson;
    highlighted?: boolean;
  }

  const { person, highlighted = false }: Props = $props();
</script>

<span
  class={[
    "inline-flex h-[1lh] max-w-full -translate-y-[0.1em] items-center gap-1 rounded-md border px-1.5 align-middle font-normal leading-[inherit] no-underline",
    highlighted
      ? "border-brand-400/40 bg-brand-400/20 text-brand-200"
      : "border-border/80 bg-muted/80 text-foreground/85",
  ]}
>
  <span class="relative flex size-3.5 shrink-0 overflow-hidden rounded-full">
    <Avatar {person} size={14} />
  </span>
  <span class="truncate">{person.name}</span>
</span>
