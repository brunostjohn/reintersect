<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { DomainStep } from "$lib/components/onboarding";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = m.onboarding_domain_page_title();
  });
</script>

<DomainStep />
