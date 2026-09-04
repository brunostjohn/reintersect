<script lang="ts">
  import { TeamStep } from "$lib/components/onboarding";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = "Invite people | Reintersect";
  });
</script>

<TeamStep />
