<script lang="ts">
  import { Toaster } from "@reintersect/ui";
  import { toast } from "svelte-sonner";

  let refreshCount = $state(0);
  let dismissCount = $state(0);

  const showUpdate = () => {
    toast("Update available", {
      id: "update-toast",
      position: "top-right",
      duration: Number.POSITIVE_INFINITY,
      action: {
        label: "Refresh",
        onClick: () => {
          refreshCount += 1;
        },
      },
      cancel: {
        label: "Dismiss",
        onClick: () => {
          dismissCount += 1;
        },
      },
    });
    toast("Other position toast", {
      id: "other-position-toast",
      position: "bottom-left",
      duration: Number.POSITIVE_INFINITY,
    });
  };
</script>

<div data-testid="toast-controls">
  <button type="button" data-testid="show-update" onclick={showUpdate}>Show update</button>
  <output data-testid="refresh-count">{refreshCount}</output>
  <output data-testid="dismiss-count">{dismissCount}</output>
</div>

<Toaster position="bottom-right" />
