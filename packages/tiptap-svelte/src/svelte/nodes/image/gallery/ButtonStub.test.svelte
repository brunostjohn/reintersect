<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLButtonAttributes } from "svelte/elements";

  interface Props extends HTMLButtonAttributes {
    children?: Snippet;
    variant?: string;
    size?: string;
    href?: string;
  }

  const { children, variant: _variant, size: _size, href: _href, ...rest }: Props = $props();
</script>

<button type="button" {...rest}>
  {@render children?.()}
</button>
