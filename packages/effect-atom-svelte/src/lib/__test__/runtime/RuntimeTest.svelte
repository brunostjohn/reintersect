<script lang="ts">
  import { Atom } from "@effect-atom/atom";
  import { Layer } from "effect";
  import { runtime, TheNumber } from "$lib/__test__/runtime/defs";
  import TestComponent from "$lib/__test__/runtime/TestComponent.svelte";
  import { RegistryProvider } from "$lib/registry";
</script>

<RegistryProvider
  initialValues={[
    Atom.initialValue(runtime.layer, Layer.succeed(TheNumber, new TheNumber({ n: 69 }))),
  ]}
>
  <TestComponent />
</RegistryProvider>
