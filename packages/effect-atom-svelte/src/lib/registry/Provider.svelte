<script lang="ts">
  import type * as Atom from "@effect-atom/atom/Atom";
  import { Registry } from "@effect-atom/atom";
  import { onMount, type Snippet, untrack } from "svelte";
  import { registryContext } from "#lib/registry/context.js";
  import { scheduleTask as scheduleTaskDefault } from "#lib/registry/scheduleTask.js";

  interface Props {
    children?: Snippet;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    initialValues?: Iterable<readonly [Atom.Atom<any>, any]> | undefined;
    scheduleTask?: ((f: () => void) => void) | undefined;
    timeoutResolution?: number | undefined;
    defaultIdleTTL?: number | undefined;
    registry?: Registry.Registry | undefined;
  }

  const {
    children,
    initialValues,
    scheduleTask,
    timeoutResolution,
    defaultIdleTTL,
    registry,
  }: Props = $props();

  const context = {
    registry:
      untrack(() => registry) ??
      Registry.make({
        scheduleTask: untrack(() => scheduleTask) ?? scheduleTaskDefault,
        initialValues: untrack(() => initialValues),
        timeoutResolution: untrack(() => timeoutResolution),
        defaultIdleTTL: untrack(() => defaultIdleTTL) ?? 400,
      }),
    timeout: undefined as ReturnType<typeof setTimeout> | undefined,
  };

  registryContext.set(context);

  onMount(() => {
    if (context.timeout) {
      clearTimeout(context.timeout);
    }

    return () => {
      context.timeout = setTimeout(() => {
        context.registry.dispose();
        context.timeout = undefined;
      }, 500);
    };
  });
</script>

{@render children?.()}

<!--
@component
A provider for the Effect Atom registry.

This component isn't reactive. It's a one-time setup. This means that you can't change its options after it's mounted.
-->
