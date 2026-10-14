<script lang="ts">
  import type { PageProps } from "./$types";
  import { ConversationsRoute } from "$lib/components/circleChat/conversations";

  const { data }: PageProps = $props();
</script>

<ConversationsRoute teamSlug={data.slug} />
