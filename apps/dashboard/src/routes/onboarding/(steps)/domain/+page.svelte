<script lang="ts">
  import { DomainStep } from "$lib/components/onboarding";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = "Claim your domain | Reintersect";
  });
</script>

<DomainStep />
