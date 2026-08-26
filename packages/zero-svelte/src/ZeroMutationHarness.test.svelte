<script lang="ts">
  import type { QueryClient } from "@tanstack/svelte-query";
  import type {
    ZeroMutationErrorNotifier,
    ZeroMutationErrorReporter,
    ZeroMutationOptions,
  } from "./types";
  import type { Z } from "./Z.svelte";
  import { QueryClientProvider } from "@tanstack/svelte-query";
  import ZeroMutationHarnessInner, {
    type TestMutationArgs,
    type TestMutationContext,
  } from "./ZeroMutationHarnessInner.test.svelte";

  interface Props {
    definition: () => ZeroMutationOptions<TestMutationArgs, TestMutationContext>;
    notifyMutationError: ZeroMutationErrorNotifier;
    queryClient: QueryClient;
    reportMutationError: ZeroMutationErrorReporter;
    zero: Pick<Z, "mutateRaw">;
  }

  interface InnerExports {
    execute: (args: TestMutationArgs) => Promise<void>;
    isPending: () => boolean;
    isPendingFor: (key: string) => boolean;
  }

  const { definition, notifyMutationError, queryClient, reportMutationError, zero }: Props =
    $props();

  let inner = $state<InnerExports>();

  export const execute = (args: TestMutationArgs) => {
    if (!inner) throw new Error("Mutation harness is not mounted");
    return inner.execute(args);
  };
  export const isPending = () => inner?.isPending() ?? false;
  export const isPendingFor = (key: string) => inner?.isPendingFor(key) ?? false;
</script>

<QueryClientProvider client={queryClient}>
  <ZeroMutationHarnessInner
    bind:this={inner}
    {definition}
    {notifyMutationError}
    {reportMutationError}
    {zero}
  />
</QueryClientProvider>
