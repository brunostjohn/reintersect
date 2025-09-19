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
  import { API_URL, ZERO_URL } from "$lib/constants";
  import type { Snippet } from "svelte";
  import { captureException } from "@sentry/sveltekit";
  import { dev } from "$app/environment";
  import { jwtDecode } from "jwt-decode";
  import { useAuthContext } from "../AuthGuard.svelte";
  import { createQuery } from "@tanstack/svelte-query";
  import { reactiveQueryArgs } from "$lib/hooks";

  interface Props
    extends Omit<
      ZeroOptions<Schema, Mutators>,
      "schema" | "server" | "mutators" | "userID" | "auth"
    > {
    children: Snippet;
  }

  const { children, kvStore, ...rest }: Props = $props();

  const auth = useAuthContext();
  const jwt = createQuery(
    reactiveQueryArgs(() => ({
      queryKey: ["zeroJwt", auth.memberId],
      refetchInterval: false,
      refetchOnWindowFocus: false,
      refetchOnMount: false,
      refetchOnReconnect: false,
      refetchIntervalInBackground: false,
      queryFn: async () => {
        const response = await fetch(`${API_URL}/auth/token`, {
          credentials: "include",
        });

        const { token } = await response.json<{ token?: string }>();

        if (!token) {
          throw new Error("No JWT found");
        }

        return token;
      },
      disabled: !auth?.memberId,
    }))
  );

  const decodedJwt = $derived($jwt.data ? jwtDecode($jwt.data) : undefined);

  // If using custom mutators, pass them in as the second type argument, such as: ZeroOptions<Schema, ReturnType<typeof createMutators>>
  const zeroOpts: ZeroOptions<Schema, Mutators> = $derived({
    ...rest,
    server: ZERO_URL,
    auth: async (e) => {
      if (e === "invalid-token") {
        await $jwt.refetch();
        return $jwt.data;
      }

      return $jwt.data;
    },
    schema,
    logLevel: dev ? "debug" : "error",
    userID: auth.memberId,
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
