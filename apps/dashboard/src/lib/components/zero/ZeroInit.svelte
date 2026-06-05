<script lang="ts">
  import type { ZeroOptions } from "@reintersect/database/zero";
  import type { Snippet } from "svelte";
  import { mutators, schema } from "@reintersect/backend/zero";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { ZeroProvider } from "$lib/components/zero";
  import { ZERO_URL } from "$lib/constants";
  import { dev } from "$lib/utils";

  interface Props
    extends Omit<ZeroOptions, "schema" | "server" | "mutators" | "userID" | "auth" | "context"> {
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
  });
</script>

<ZeroProvider options={zeroOpts}> {@render children?.()} </ZeroProvider>
