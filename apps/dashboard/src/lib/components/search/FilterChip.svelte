<script lang="ts">
   
  import type { Snippet } from "svelte";
  import type { MultiToggleState } from "$lib/hooks";
   
  import type { crossfade } from "svelte/transition";

  interface Props {
    children?: Snippet;
    key: "everything" | "conversations" | "people" | "circles";
    multiToggleState: MultiToggleState<
      readonly ("everything" | "conversations" | "people" | "circles")[]
    >;
    send: ReturnType<typeof crossfade>[0];
    receive: ReturnType<typeof crossfade>[1];
  }

  const { children, key, multiToggleState, send, receive }: Props = $props();

  const pressed = $derived(multiToggleState.get(key));
  const onPressedChange = $derived((pressed: boolean) => multiToggleState.set(key, pressed));
</script>

<button
  type="button"
  aria-pressed={pressed ? "true" : undefined}
  onclick={() => onPressedChange(!pressed)}
  class="relative flex h-fit items-center gap-2 rounded-md px-2 py-1 text-muted-foreground transition-all"
  class:hover:text-primary={!pressed}
  class:text-primary={pressed}
>
  {#if pressed}
    <div
      class="absolute inset-0 z-0 rounded-md bg-accent"
      aria-hidden="true"
      in:receive={{ key: "filter" }}
      out:send={{ key: "filter" }}
    ></div>
  {/if}
  <p class="z-10 text-sm transition-all">
    {@render children?.()}
  </p>
</button>
<!-- <Toggle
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
</Toggle> -->
