<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { PlanStep } from "$lib/components/onboarding";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = m.onboarding_plan_page_title();
  });
</script>

<PlanStep />
