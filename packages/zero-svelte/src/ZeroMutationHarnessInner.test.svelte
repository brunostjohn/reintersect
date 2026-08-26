<script lang="ts">
  import type {
    ZeroMutationErrorNotifier,
    ZeroMutationErrorReporter,
    ZeroMutationOptions,
  } from "./types";
  import type { Z } from "./Z.svelte";
  import { setContext } from "svelte";
  import { ZERO_CONTEXT_KEY, ZERO_MUTATION_REPORTER_CONTEXT_KEY } from "./context";
  import { createUseZeroMutation } from "./zeroMutation.svelte";

  export type TestMutationArgs = { readonly id: string };
  export type TestMutationContext = { readonly token: string } | undefined;

  interface Props {
    definition: () => ZeroMutationOptions<TestMutationArgs, TestMutationContext>;
    notifyMutationError: ZeroMutationErrorNotifier;
    reportMutationError: ZeroMutationErrorReporter;
    zero: Pick<Z, "mutateRaw">;
  }

  const { definition, notifyMutationError, reportMutationError, zero }: Props = $props();

  // svelte-ignore state_referenced_locally
  setContext(ZERO_CONTEXT_KEY, zero);
  // svelte-ignore state_referenced_locally
  setContext(ZERO_MUTATION_REPORTER_CONTEXT_KEY, reportMutationError);

  // svelte-ignore state_referenced_locally
  const mutation = createUseZeroMutation(notifyMutationError)<
    TestMutationArgs,
    TestMutationContext
  >(definition);

  export const execute = (args: TestMutationArgs) => mutation.mutate(args);
  export const isPending = () => mutation.isPending;
  export const isPendingFor = (key: string) => mutation.isPendingFor(key);
</script>
