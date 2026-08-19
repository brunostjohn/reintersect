<script lang="ts">
  import type { RichContentActionRegistry } from "./richContentActions";
  import { untrack } from "svelte";
  import RichContentActionNode from "./RichContentActionNode.test.svelte";
  import { setRichContentActionRegistry } from "./richContentActions";

  interface Props {
    registry: RichContentActionRegistry;
  }

  const { registry }: Props = $props();
  setRichContentActionRegistry(untrack(() => registry));
</script>

<RichContentActionNode />
