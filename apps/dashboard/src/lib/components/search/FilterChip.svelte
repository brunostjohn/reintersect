<script lang="ts">
  import { cn, Toggle } from "@reintersect/ui";
  import type { Snippet } from "svelte";
  import type { MultiToggleState } from "$lib/hooks";

  interface Props {
    children?: Snippet;
    key: "everything" | "conversations" | "people" | "circles";
    multiToggleState: MultiToggleState<
      readonly ("everything" | "conversations" | "people" | "circles")[]
    >;
  }

  const { children, key, multiToggleState }: Props = $props();

  const pressed = $derived(multiToggleState.get(key));
  const onPressedChange = $derived((pressed: boolean) => multiToggleState.set(key, pressed));
</script>

<Toggle
  class={cn("h-fit px-2 py-1", pressed && "bg-accent text-accent-foreground")}
  {pressed}
  {onPressedChange}
>
  <p
    class="text-sm transition-all"
    class:text-muted-foreground={!pressed}
    class:text-primary={pressed}
  >
    {@render children?.()}
  </p>
</Toggle>
