<script lang="ts">
  import Rows3 from "@lucide/svelte/icons/rows-3";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { Tooltip } from "bits-ui";
  import TableBarMenu from "./TableBarMenu.svelte";

  const noop = () => undefined;
</script>

<Tooltip.Provider>
  <TableBarMenu
    label="Row"
    icon={Rows3}
    inserts={[{ label: "Insert row above", icon: Rows3, disabledReason: null, run: noop }]}
    remove={{ label: "Delete row", icon: Trash2, disabledReason: null, destructive: true, run: noop }}
  />
</Tooltip.Provider>
