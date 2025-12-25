<script lang="ts">
  import { RegistryProvider } from "$lib/registry";
  import TestComponent from "./TestComponent.svelte";
</script>

<RegistryProvider>
  <TestComponent />
</RegistryProvider>
