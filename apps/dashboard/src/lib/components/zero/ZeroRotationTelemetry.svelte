<script lang="ts">
  import { useZero } from "@reintersect/zero-svelte";
  import { captureException } from "@sentry/sveltekit";
  import { analytics } from "$lib/analytics";

  const zero = useZero();

  let reportedRotationCount = 0;
  let reportedRotationLimited = false;

  $effect(() => {
    const count = zero.rotationCount;
    if (count <= reportedRotationCount) return;

    reportedRotationCount = count;
    analytics.capture("zero_client_rotated", { rotation_count: count });
  });

  $effect(() => {
    if (!zero.rotationLimited || reportedRotationLimited) return;

    reportedRotationLimited = true;
    captureException(new Error("Zero client rotation circuit breaker tripped"));
  });
</script>
