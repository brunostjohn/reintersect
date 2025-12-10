<script lang="ts">
  import { Button } from "$lib/components/ui";
  import type { Snippet } from "svelte";
  import { Ellipsis } from "lucide-svelte";
  import { dropdownOrContextMenuContextKey, triggerDropdownContextKey } from "./utils/contextKeys";
  import { getContext } from "svelte";
  import { watch } from "runed";

  interface Props {
    child?: Snippet<[{ props: Record<string, unknown> }]>;
    children?: Snippet;
    ref?: HTMLButtonElement | null;
    class?: string;
  }

  let { child: childMaybe, children, ref = $bindable(null), class: className }: Props = $props();

  const ctx = getContext<{ triggerElement: HTMLButtonElement | null }>(
    dropdownOrContextMenuContextKey
  );

  watch(
    () => ref,
    (newVal) => {
      if (newVal) {
        ctx.triggerElement = newVal;
      }
    }
  );

  const triggerDropdown = getContext<() => void | undefined>(triggerDropdownContextKey);

  const propsThing = { onclick: triggerDropdown };
</script>

{#if childMaybe}
  {@render childMaybe({ props: propsThing })}
{:else}
  <Button
    size={children ? undefined : "icon"}
    variant={children ? undefined : "outline"}
    bind:ref
    class={className}
    {...propsThing}
  >
    {#if children}
      {@render children?.()}
    {:else}
      <Ellipsis />
    {/if}
  </Button>
{/if}
