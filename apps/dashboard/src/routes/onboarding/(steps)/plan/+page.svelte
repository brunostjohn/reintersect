<script lang="ts">
  import { PlanStep } from "$lib/components/onboarding";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = "Your Claude or ChatGPT plan | Reintersect";
  });
</script>

<PlanStep />
