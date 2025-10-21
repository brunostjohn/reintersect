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
  import { tick, type Snippet } from "svelte";
  import { captureException } from "@sentry/sveltekit";
  import { dev } from "$app/environment";
  import { useAuthContext } from "../AuthGuard.svelte";
  import { createQuery } from "@tanstack/svelte-query";
  import { reactiveQueryArgs } from "$lib/hooks";
  import { fromStore } from "svelte/store";

  interface Props
    extends Omit<
      ZeroOptions<Schema, Mutators>,
      "schema" | "server" | "mutators" | "userID" | "auth"
    > {
    children: Snippet;
  }

  const { children, kvStore, ...rest }: Props = $props();

  const auth = useAuthContext();
  const __jwtQuery = createQuery(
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

  const jwtQuery = fromStore(__jwtQuery);
  const jwt = $derived(jwtQuery.current.data);

  // If using custom mutators, pass them in as the second type argument, such as: ZeroOptions<Schema, ReturnType<typeof createMutators>>
  const zeroOpts: ZeroOptions<Schema, Mutators> = $derived({
    ...rest,
    server: ZERO_URL,
    auth: async (e) => {
      if (e === "invalid-token") {
        await jwtQuery.current.refetch();
        await tick();
        return jwt;
      }

      return jwt;
    },
    schema,
    logLevel: dev ? "debug" : "error",
    userID: auth.memberId,
    kvStore: kvStore ?? "idb",
    mutators:
      auth?.memberId && auth?.orgId && auth?.userId
        ? createClientMutators({
            memberId: auth.memberId,
            orgId: auth.orgId,
            userId: auth.userId,
          } satisfies SessionContext)
        : undefined,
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
