<script lang="ts">
  import { RegistryProvider } from "$lib/registry";
  import TestComponent from "./TestComponent.svelte";
  import { Atom } from "@effect-atom/atom";
  import { runtime, TheNumber } from "./defs";
  import { Layer } from "effect";
</script>

<RegistryProvider
  initialValues={[
    Atom.initialValue(runtime.layer, Layer.succeed(TheNumber, new TheNumber({ n: 69 }))),
  ]}
>
  <TestComponent />
</RegistryProvider>
