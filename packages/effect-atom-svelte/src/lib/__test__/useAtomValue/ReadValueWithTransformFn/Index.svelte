<script lang="ts">
  import TestComponent from "$lib/__test__/useAtomValue/ReadValueWithTransformFn/TestComponent.svelte";
  import { RegistryProvider } from "$lib/registry";
</script>

<RegistryProvider> <TestComponent /> </RegistryProvider>
