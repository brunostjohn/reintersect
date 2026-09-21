<script lang="ts">
  import { Popover } from "bits-ui";

  let { ref = $bindable(null), ...props }: Popover.ContentProps = $props();
</script>

<Popover.Portal>
  <Popover.Content bind:ref {...props} />
</Popover.Portal>
