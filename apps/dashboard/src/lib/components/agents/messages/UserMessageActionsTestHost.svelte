<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { Tooltip } from "@reintersect/ui";
  import UserMessageActions from "$lib/components/agents/messages/UserMessageActions.svelte";

  type Props = ComponentProps<typeof UserMessageActions>;

  const props: Props = $props();
</script>

<Tooltip.Provider>
  <UserMessageActions {...props} />
</Tooltip.Provider>
