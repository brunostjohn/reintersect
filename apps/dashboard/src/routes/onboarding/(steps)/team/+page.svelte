<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { TeamStep } from "$lib/components/onboarding";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = m.onboarding_team_page_title();
  });
</script>

<TeamStep />
