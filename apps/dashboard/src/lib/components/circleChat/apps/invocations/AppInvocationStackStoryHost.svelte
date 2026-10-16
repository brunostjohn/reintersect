<script lang="ts">
  import type { AppInvocationRow } from "./types";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { Option, Schema } from "effect";
  import { setStoryZero } from "$lib/components/agents/storyZero";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import AppInvocationStack from "./AppInvocationStack.svelte";

  interface Props {
    invocations: ReadonlyArray<AppInvocationRow>;
  }

  const { invocations }: Props = $props();

  const DismissArgs = Schema.Struct({ invocationId: Schema.String });

  let dismissed = $state<ReadonlyArray<string>>([]);

  const shown = $derived(invocations.filter(({ id }) => !dismissed.includes(id)));

  setQueryClientContext(new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  setStoryZero(
    () => ({ current: undefined, details: { type: "complete" } }),
    ({ args }) => {
      Option.map(Schema.decodeUnknownOption(DismissArgs)(args), ({ invocationId }) => {
        dismissed = [...dismissed, invocationId];
      });

      return Promise.resolve();
    },
  );
</script>

<PrimitiveStoryFrame>
  <AppInvocationStack invocations={shown} />
  {#if shown.length === 0}
    <p class="text-xs text-muted-foreground">Nothing open</p>
  {/if}
</PrimitiveStoryFrame>
