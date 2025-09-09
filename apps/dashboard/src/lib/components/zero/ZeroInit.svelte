<script module lang="ts">
  // Export a typed version of useZero that knows about your specific schema
  // If using custom mutators, pass them in as the second type argument, such as <Schema, ReturnType<typeof createMutators>>
  export const useZero = () => useZeroGeneric<Schema, Mutators>();
  import { ZeroProvider, useZeroGeneric } from "$lib/components/zero";
</script>

<script lang="ts">
  import { type ZeroOptions } from "@rocicorp/zero";
  import {
    createMutators,
    schema,
    type Mutators,
    type Schema,
  } from "@reintersect/backend/zeroSchema";
  import { ZERO_URL } from "$lib/constants";
  import type { Snippet } from "svelte";
  import { captureException } from "@sentry/sveltekit";
  import { dev } from "$app/environment";

  interface Props
    extends Omit<ZeroOptions<Schema, Mutators>, "schema" | "server" | "mutators" | "userID"> {
    children: Snippet;
    userID?: string;
  }

  const { children, userID, kvStore, ...rest }: Props = $props();

  // If using custom mutators, pass them in as the second type argument, such as: ZeroOptions<Schema, ReturnType<typeof createMutators>>
  const zeroOpts: ZeroOptions<Schema, Mutators> = $derived({
    ...rest,
    server: ZERO_URL,
    schema,
    userID: userID ?? "anon",
    kvStore: kvStore ?? "idb",
    mutators: createMutators(),
    onError: (msg, ...rest) => {
      captureException(new Error(msg), {
        extra: { restArray: rest },
      });

      if (dev) console.error(msg, rest);
    },
  });
</script>

<ZeroProvider options={zeroOpts}>
  {@render children?.()}
</ZeroProvider>
