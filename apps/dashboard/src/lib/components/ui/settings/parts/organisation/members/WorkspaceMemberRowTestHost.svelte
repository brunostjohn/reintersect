<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { Tooltip } from "@reintersect/ui";
  import WorkspaceMemberRow from "./WorkspaceMemberRow.svelte";

  const props: ComponentProps<typeof WorkspaceMemberRow> = $props();
</script>

<Tooltip.Provider><WorkspaceMemberRow {...props} /></Tooltip.Provider>
