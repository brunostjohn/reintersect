<script lang="ts">
  import { ZeroProvider } from "$lib/components/zero";
  import { type ZeroOptions } from "@rocicorp/zero";
  import { mutators, schema } from "@reintersect/backend/zeroSchema";
  import { ZERO_URL } from "$lib/constants";
  import { type Snippet } from "svelte";
  import { captureException } from "@sentry/sveltekit";
  import { dev } from "$app/environment";
  import { useAuthContext } from "../AuthGuard.svelte";

  interface Props extends Omit<ZeroOptions, "schema" | "server" | "mutators" | "userID" | "auth"> {
    children: Snippet;
  }

  const { children, kvStore, ...rest }: Props = $props();

  const auth = useAuthContext();

  const zeroOpts: ZeroOptions = $derived({
    ...rest,
    cacheURL: ZERO_URL,
    schema,
    logLevel: dev ? "debug" : "error",
    userID: auth.userId,
    kvStore: kvStore ?? "idb",
    mutators: auth?.memberId && auth?.orgId && auth?.userId ? mutators : undefined,
    context: { memberId: auth.memberId, orgId: auth.orgId, userId: auth.userId },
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
