<script lang="ts">
  import TestComponent from "#lib/__test__/useAtomValue/WorkWithComputedAtom/TestComponent.svelte";
  import { RegistryProvider } from "#lib/registry/index.js";
</script>

<RegistryProvider> <TestComponent /> </RegistryProvider>
