<script lang="ts">
  import { useZero } from "@reintersect/zero-svelte";

  const E2E_SERVER_MUTATIONS = "__REINTERSECT_E2E_SERVER_MUTATIONS__";

  interface E2eServerMutationControl {
    hasOutstandingServerMutations: boolean;
    waitForServerMutations: (options?: {
      signal?: AbortSignal;
      timeoutMs?: number;
    }) => Promise<void>;
  }

  const zero = useZero();

  if (import.meta.env.VITE_PLAYWRIGHT && typeof window !== "undefined") {
    Object.assign(window, {
      [E2E_SERVER_MUTATIONS]: zero satisfies E2eServerMutationControl,
    });
  }
</script>
