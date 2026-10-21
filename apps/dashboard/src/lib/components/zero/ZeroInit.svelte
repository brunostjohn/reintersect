<script lang="ts">
  import type { ZeroOptions } from "@reintersect/database/zero";
  import type { Snippet } from "svelte";
  import { mutators, schema } from "@reintersect/zero";
  import { reportZeroMutationError } from "$lib/backendClient";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { ZeroProvider } from "$lib/components/zero";
  import { ZERO_URL } from "$lib/constants";
  import { getProduct, productHeaders } from "$lib/product";
  import { zeroTraceparent } from "$lib/traceparent";
  import { useAppUpdate } from "$lib/updates";
  import { dev } from "$lib/utils";
  import ZeroRotationTelemetry from "./ZeroRotationTelemetry.svelte";
  import ZeroWakeListener from "./ZeroWakeListener.svelte";

  interface Props
    extends Omit<
      ZeroOptions,
      "schema" | "server" | "mutators" | "userID" | "storageKey" | "auth" | "context"
    > {
    children: Snippet;
  }

  const { children, kvStore, ...rest }: Props = $props();

  const auth = useAuthContext();
  const appUpdate = useAppUpdate();

  // Keep Zero tied to the auth ids only. Auth Query refetches can replace the auth model
  // without changing these strings, and Svelte will stop propagation in that case.
  const userId = $derived(auth.userId);
  const memberId = $derived(auth.memberId);
  const orgId = $derived(auth.orgId);

  const zeroOpts: ZeroOptions = $derived({
    ...rest,
    cacheURL: ZERO_URL,
    mutateHeaders: { ...rest.mutateHeaders, ...productHeaders() },
    queryHeaders: { ...rest.queryHeaders, ...productHeaders() },
    schema,
    getTraceparent: zeroTraceparent,
    logLevel: dev ? "debug" : "error",
    userID: userId,
    storageKey: memberId,
    kvStore: kvStore ?? "idb",
    mutators: memberId && orgId && userId ? mutators : undefined,
    context: { memberId, orgId, userId, product: getProduct() },
    onUpdateNeeded: (reason) => appUpdate.zeroUpdateNeeded(reason),
  });
  const zeroE2eMutationControl = import.meta.env.VITE_PLAYWRIGHT
    ? import("./ZeroE2eMutationControl.svelte")
    : undefined;
</script>

<ZeroProvider options={zeroOpts} reportMutationError={reportZeroMutationError}>
  {#if zeroE2eMutationControl}
    {#await zeroE2eMutationControl then module}
      {@const E2eMutationControl = module.default}
      <E2eMutationControl />
    {/await}
  {/if}
  <ZeroWakeListener />
  <ZeroRotationTelemetry />
  {@render children?.()}
</ZeroProvider>
