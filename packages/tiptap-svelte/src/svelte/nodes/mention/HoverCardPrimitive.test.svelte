<script lang="ts">
  import { onMount, type Snippet } from "svelte";

  interface Props {
    open?: boolean;
    openDelay?: number;
    child?: Snippet<
      [
        {
          props: {
            id: string;
            role: string;
            "aria-haspopup": string;
          };
        },
      ]
    >;
    children?: Snippet;
    [key: string]: unknown;
  }

  let { open = $bindable(false), openDelay, child, children }: Props = $props();

  onMount(() => {
    if (openDelay !== undefined) open = true;
  });
</script>

{#if child}
  {@render child({ props: { id: "hover-trigger", role: "button", "aria-haspopup": "dialog" } })}
{:else}
  {@render children?.()}
{/if}
