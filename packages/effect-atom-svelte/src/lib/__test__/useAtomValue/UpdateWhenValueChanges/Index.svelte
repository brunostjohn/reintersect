<script lang="ts">
  import { RegistryProvider } from "$lib/registry";
  import TestComponent from "./TestComponent.svelte";
  import type { Registry } from "@effect-atom/atom";

  interface Props {
    registry: Registry.Registry;
  }

  const { registry }: Props = $props();
</script>

<RegistryProvider {registry}>
  <TestComponent />
</RegistryProvider>
