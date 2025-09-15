<script lang="ts">
  import { ZeroProvider } from "$lib/components/zero";
  import { type ZeroOptions } from "@rocicorp/zero";
  import {
    createClientMutators,
    schema,
    type Mutators,
    type Schema,
    type SessionContext,
  } from "@reintersect/backend/zeroSchema";
  import { ZERO_URL } from "$lib/constants";
  import type { Snippet } from "svelte";
  import { captureException } from "@sentry/sveltekit";
  import { dev } from "$app/environment";
  import type { JwtPayload } from "jwt-decode";

  interface Props
    extends Omit<ZeroOptions<Schema, Mutators>, "schema" | "server" | "mutators" | "userID"> {
    children: Snippet;
    userID: string;
    decodedJwt?: JwtPayload;
  }

  const { children, userID, kvStore, decodedJwt, auth, ...rest }: Props = $props();

  // If using custom mutators, pass them in as the second type argument, such as: ZeroOptions<Schema, ReturnType<typeof createMutators>>
  const zeroOpts: ZeroOptions<Schema, Mutators> = $derived({
    ...rest,
    server: ZERO_URL,
    auth,
    schema,
    logLevel: dev ? "debug" : "error",
    userID: userID ?? "anon",
    kvStore: kvStore ?? "idb",
    mutators: decodedJwt ? createClientMutators(decodedJwt as SessionContext) : undefined,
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
