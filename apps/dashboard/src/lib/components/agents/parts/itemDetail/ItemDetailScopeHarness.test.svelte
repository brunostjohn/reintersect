<script lang="ts">
  import type { ComponentProps } from "svelte";
  import type { ItemDetailScope } from "./types";
  import ChainItemDetailHarness from "./ChainItemDetailHarness.test.svelte";
  import { provideItemDetailScope } from "./itemDetailScope.svelte";

  interface Props {
    getScope: () => ItemDetailScope;
    getOptions: ComponentProps<typeof ChainItemDetailHarness>["getOptions"];
  }

  const { getScope, getOptions }: Props = $props();

  provideItemDetailScope(() => getScope());

  let consumer = $state<ReturnType<typeof ChainItemDetailHarness>>();

  export const part = () => consumer?.part();
  export const status = () => consumer?.status();
</script>

<ChainItemDetailHarness bind:this={consumer} {getOptions} />
