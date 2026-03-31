<script lang="ts">
  import { toast } from "svelte-sonner";
  import { updated } from "$app/state";

  $effect(() => {
    if (updated.current) {
      toast("Reintersect is out of date.", {
        id: "update-please",
        description: "To access the latest features and improvements, please refresh the page.",
        position: "top-right",
        dismissable: true,
        classes: {
          actionButton: "!bg-primary !text-primary-foreground",
        },
        cancel: {
          label: "Dismiss",
          onClick: () => {
            toast.dismiss("update-please");
          },
        },
        duration: Infinity,
        action: {
          label: "Refresh",
          onClick: () => {
            location.reload();
          },
        },
      });
    }
  });
</script>
