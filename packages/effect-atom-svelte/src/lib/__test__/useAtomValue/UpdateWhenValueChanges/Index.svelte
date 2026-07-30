<script lang="ts">
  import type { Registry } from "@effect-atom/atom";
  import TestComponent from "#lib/__test__/useAtomValue/UpdateWhenValueChanges/TestComponent.svelte";
  import { RegistryProvider } from "#lib/registry/index.js";

  interface Props {
    registry: Registry.Registry;
  }

  const { registry }: Props = $props();
</script>

<RegistryProvider {registry}> <TestComponent /> </RegistryProvider>
