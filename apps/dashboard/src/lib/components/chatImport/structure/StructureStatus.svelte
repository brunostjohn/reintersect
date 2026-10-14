<script lang="ts">
  import type { StructureRow } from "./structureView";
  import { Option } from "effect";
  import { testIdProps } from "$lib/utils";
  import { structureView } from "./structureView";

  interface Props {
    row: StructureRow;
  }

  const { row }: Props = $props();

  const view = $derived(Option.getOrUndefined(structureView(row)));
</script>

{#if view}
  <p
    class="text-pretty text-[13px] leading-5 tabular-nums"
    data-structure={view.kind}
    role={view.kind === "running" ? "status" : undefined}
    {...testIdProps("chatImportStructureStatus")}
  >
    {view.text}
  </p>
{/if}
