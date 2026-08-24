<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    open?: boolean;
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

  let { open = $bindable(false), child, children }: Props = $props();
</script>

{#if child}
  {@render child({ props: { id: "hover-trigger", role: "button", "aria-haspopup": "dialog" } })}
{:else}
  {@render children?.()}
{/if}
